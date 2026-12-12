import {actionCost, validatePlan} from '../core/actions.mjs';
import {actionRepeatPercent, cohesionPercent} from '../core/action-yield.mjs';
import {campaignDefinition, resolveCampaignBundle} from '../core/campaign.mjs';
import {districtTotals} from '../core/polls.mjs';
import {duelPreview} from './duelos.mjs';
import {suggestCampaignPlan} from './play.mjs';
import {campaignOpportunities} from './preview.mjs';

// Compare the margins as shares of local ballots, not raw numbers of votes.
// One ordinary poll error band for defence and two for attack are selection
// thresholds, not a conversion from campaign support to votes or a forecast.
function destinations(state, bundle, objective) {
  const {config, provinces} = bundle, own = state.parties.P1;
  const poll = state.publishedPolls.P1, band = config.polls.defaultNoiseBp;
  const map = new Set(campaignOpportunities(poll, bundle).map(d => d.provinceId));
  const previous = state.timeline.filter(e => e.turn === poll.turn && poll.turn > 0);
  const recent = new Set(previous.filter(e => e.kind === 'plan' &&
    ['visit', 'advertise'].includes(e.actionId)).map(e => e.target));
  const partners = new Set(config.parties.filter(p => p.id !== 'P1' && objective !== 'seats'
    && poll.projection?.[p.id]?.median > 0 && own.relations[p.id] >= 0
    && config.topics.filter(t => p.positions[t.id] !== own.positions[t.id]).length <= 2).map(p => p.id));
  const visit = config.candidateActions.find(a => a.id === 'visit').effect.localSupport;
  const advertising = config.staffActions.find(a => a.id === 'advertise').effect.localSupport / visit;
  const condition = cohesionPercent(own.cohesion, config) / 100 *
    (own.energy < config.support.energyLowBelow ? config.support.energyLowPercent / 100 : 1);
  const choices = [];
  for (const district of provinces.districts) {
    const id = district.id, entry = poll.districts[id], op = entry?.opportunity;
    if (!op?.present || entry.campaignReachAtLimit) continue;
    const ballots = districtTotals(bundle, district).candidateVotes;
    const localBand = ballots * band / 10000;
    const repeat = actionRepeatPercent('visit', own.repeatCounts['visit:' + id] || 0, config) / 100;
    const visiting = condition * repeat;
    // Avoid re-evaluating the map's tie-break for plainly unreachable seats.
    const upper = localBand * Math.max(visiting, advertising);
    if ((op.attack?.votesNeeded ?? Infinity) > 2 * upper &&
        (op.defense?.votesMargin ?? Infinity) > upper) continue;
    const duel = duelPreview(state, bundle, id);
    if (!duel?.against) continue;
    const attack = duel.kind === 'attack';
    const margin = duel.votes / (localBand * (attack ? 2 : 1));
    const contested = previous.some(e => e.kind === 'rival' && e.actionId === 'visit'
      && e.target === id && e.partyId === duel.against);
    // Prefer a new seat against an opponent outside a plausible coalition.
    // The map and a confirmed rival visit break close contests, never the cap.
    // Larger districts can swing more than one seat. Keep the size bonus
    // below a doubling even in Madrid (37), so close races elsewhere compete.
    const priority = (1 + district.seats / 40) * (attack ? 1.4 : 1)
      * (partners.has(duel.against) ? 0.55 : 1)
      * (map.has(id) ? 1.1 : 1) * (contested ? 1.2 : 1) * (recent.has(id) ? 0.5 : 1);
    const score = strength => margin <= strength ? priority / (1 + margin / strength) : 0;
    choices.push({duel, attack, visit: score(visiting) * repeat, ad: score(advertising)});
  }
  // Keep the better use of each action. A tired candidate may be better off
  // defending a very narrow lead while the team pursues the harder seat.
  let best = 0, pair = null;
  for (const a of choices) for (const b of choices) {
    if (a === b || !a.visit || !b.ad || !(a.attack || b.attack)) continue;
    if (a.visit + b.ad > best) {
      best = a.visit + b.ad;
      pair = {primary: a.duel, secondary: b.duel};
    }
  }
  return pair;
}

// Keep one useful task from the normal public team advice, including a real
// meeting route or a rehearsal before the debate. Don't buy a second advert.
function supportTask(task, state, bundle, objective) {
  const {config, content} = bundle, own = state.parties.P1;
  const debate = content.events.find(e => e.id === 'E07')?.turn;
  if (task.id === 'prepare' && state.turn < debate && own.readiness < 3)
    return state.turn >= debate - 3 ? 4 : 1;
  if (task.id === 'mediate' && objective !== 'seats' &&
      own.relations[task.target] < config.resources.relation.max) return 3;
  if (task.id === 'organize' && state.turn <= config.turns - 2 &&
      own.organization[task.target] < config.resources.organization.max) return 2;
  return 0;
}

export function territorialPlay(state, sourceBundle, {reserveBudget = null} = {}) {
  if (state?.rulesVersion !== '0.8.5' || state.phase !== 'planning') return null;
  const poll = state.publishedPolls?.P1;
  if (!poll?.districts || poll.turn !== state.turn - 1) return null;
  const available = state.selectedStaff.filter(id => !state.reservedStaff.includes(id));
  if (!available.length) return null;
  const bundle = resolveCampaignBundle(sourceBundle, state), own = state.parties.P1;
  const visit = actionCost(state, bundle, 'P1', 'candidate', 'visit');
  const ad = actionCost(state, bundle, 'P1', available[0], 'advertise');
  const reserve = Number.isFinite(reserveBudget) ? Math.max(0, reserveBudget)
    : state.turn >= bundle.config.turns - 2 ? bundle.config.negotiation.counterofferBudgetCost : 0;
  if (visit.budget + ad.budget + reserve > own.budget || visit.energy + ad.energy > own.energy) return null;
  const objective = campaignDefinition(bundle, state).objective.kind;
  const pair = destinations(state, bundle, objective);
  if (!pair) return null;
  const candidate = {id: 'visit', target: pair.primary.provinceId};
  const extraReserve = Math.max(reserve, state.turn < bundle.config.turns ? visit.budget : 0);
  const spare = own.budget - visit.budget - ad.budget - extraReserve;
  const suggestion = available.length > 1 && spare > 0
    ? suggestCampaignPlan(state, bundle, {candidate, provinceId: candidate.target, reserveBudget}) : null;
  const staff = Object.fromEntries(available.map(id => [id, {id: 'wait', target: null}]));
  let actor = available[0], priority = 0;
  for (const id of available) {
    const task = suggestion?.plan.staff[id];
    if (!task) continue;
    const worth = supportTask(task, state, bundle, objective);
    const cost = actionCost(state, bundle, 'P1', id, task.id, task.target);
    if (worth <= priority || cost.budget > spare) continue;
    priority = worth;
    staff[id] = {...task};
    actor = available.find(other => other !== id);
  }
  staff[actor] = {id: 'advertise', target: pair.secondary.provinceId};
  const plan = {candidate, staff}, check = validatePlan(state, plan, bundle);
  return check.ok && check.cost.budget + reserve <= own.budget
    ? {plan, cost: check.cost, ...pair, actor} : null;
}
