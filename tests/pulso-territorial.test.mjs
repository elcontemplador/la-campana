import test from 'node:test';
import assert from 'node:assert/strict';
import {actionCost, validatePlan} from '../app/js/core/actions.mjs';
import {campaignCommitments, resolveCampaignBundle} from '../app/js/core/campaign.mjs';
import {districtTotals} from '../app/js/core/polls.mjs';
import {territorialPlay} from '../app/js/ui/pulso-territorial.mjs';
import {duelPreview} from '../app/js/ui/duelos.mjs';
import {bundle, command, finishEvent, newGame} from './helpers.mjs';

function check(state, play = territorialPlay(state, bundle)) {
  assert.ok(play);
  const {plan, cost, primary, secondary, actor} = play;
  assert.notEqual(primary.provinceId, secondary.provinceId);
  assert.ok([primary, secondary].some(d => d.kind === 'attack'));
  for (const duel of [primary, secondary]) {
    assert.ok(duel.against && duel.rivalName);
    assert.deepEqual(duel, duelPreview(state, bundle, duel.provinceId));
    assert.equal(state.publishedPolls.P1.districts[duel.provinceId].campaignReachAtLimit, false);
  }
  assert.deepEqual(plan.candidate, {id: 'visit', target: primary.provinceId});
  assert.deepEqual(plan.staff[actor], {id: 'advertise', target: secondary.provinceId});
  assert.equal(Object.values(plan.staff).filter(t => t.id === 'advertise').length, 1);
  const valid = validatePlan(state, plan, bundle);
  assert.ok(valid.ok);
  assert.deepEqual(cost, valid.cost);
  return play;
}

test('el borrador es editable y al confirmarlo deja dos acciones locales con el coste previsto', () => {
  const state = finishEvent(newGame()), before = structuredClone(state);
  const play = check(state), {plan, actor, cost} = play;
  const after = command(state, 'CONFIRM_PLAN', {plan});
  assert.equal(after.turn, state.turn);
  assert.equal(after.phase, 'debrief');
  assert.equal(after.parties.P1.budget, state.parties.P1.budget - cost.budget);
  for (const [id, task] of [['candidate', plan.candidate], [actor, plan.staff[actor]]]) {
    const entry = after.lastTransition.entries.find(e => e.actorId === id);
    assert.equal(entry.actionId, task.id);
    assert.equal(entry.target, task.target);
    assert.ok(entry.changes.some(c => c.stat === 'support' && c.delta > 0));
  }
  const edit = territorialPlay(state, bundle);
  edit.plan.staff[actor].id = 'wait';
  edit.primary.votes = 99;
  assert.deepEqual(territorialPlay(state, bundle), play);
  assert.deepEqual(state, before);
});

test('la noticia puede ocupar a una persona, la otra sigue disponible para publicidad', () => {
  const start = finishEvent(newGame());
  const after = command(start, 'CONFIRM_PLAN', {plan: check(start).plan});
  const next = finishEvent(command(after, 'CONTINUE'), 'delegate');
  assert.equal(next.reservedStaff.length, 1);
  const {plan, actor} = check(next);
  assert.deepEqual(Object.keys(plan.staff), [actor]);
  assert.ok(!next.reservedStaff.includes(actor));
  assert.equal(territorialPlay({...next, reservedStaff: next.selectedStaff}, bundle), null);
});

test('el equipo conserva tareas útiles y prepara el debate sin duplicar publicidad', () => {
  let state = finishEvent(newGame());
  for (const task of ['organize', 'mediate', 'prepare']) {
    const {plan, actor} = check(state);
    const other = state.selectedStaff.find(id => id !== actor);
    assert.equal(plan.staff[other].id, task);
    const after = command(state, 'CONFIRM_PLAN', {plan});
    const result = after.lastTransition.entries.find(e => e.actorId === other);
    assert.ok(result.changes.some(c => c.delta > 0));
    state = finishEvent(command(after, 'CONTINUE'));
  }
  assert.equal(territorialPlay(state, bundle), null, 'el plan completo ya no cabe en caja');
});

test('Bisagra limita ambos destinos a las provincias donde se presenta la candidatura', () => {
  const setup = {campaignScenario: 'bisagra', partyIdentity: 'verde', province: '15'};
  const state = finishEvent(newGame('pulso-init-verde', {...setup, commitments: campaignCommitments(bundle, setup)}));
  const {primary, secondary} = check(state);
  const allowed = resolveCampaignBundle(bundle, state).config.parties.find(p => p.id === 'P1').eligibility;
  assert.ok([primary, secondary].every(d => allowed.includes(d.provinceId)));
});

test('no mira sondeos ni tareas rivales privados, pesos ocultos, semilla o recuento', () => {
  const start = finishEvent(newGame());
  const state = finishEvent(command(command(start, 'CONFIRM_PLAN', {plan: check(start).plan}), 'CONTINUE'));
  const play = check(state);
  const hidden = {get() { throw new Error('Dato oculto'); }};
  const own = Object.create(state.parties.P1, {campaignDelta: hidden});
  const parties = Object.create(null, {P1: {value: own}, P2: hidden});
  const polls = Object.create(null, {P1: {value: state.publishedPolls.P1}, P2: hidden});
  const timeline = [...state.timeline, {kind: 'rival', actionId: 'visit', turn: state.turn,
    partyId: play.secondary.against, target: play.secondary.provinceId}];
  const publicState = Object.create(state, {parties: {value: parties}, publishedPolls: {value: polls},
    timeline: {value: timeline}, seed: hidden, electionResult: hidden, commandLog: hidden, lastTransition: hidden});
  assert.deepEqual(territorialPlay(publicState, bundle), play);
});

// Directed boundaries below use edited resources or poll snapshots. They are
// not samples of how frequently these situations occur in play.
test('requiere 085, planificación y la última publicación', () => {
  const game = newGame(), state = finishEvent(game);
  for (const invalid of [null, game, {...state, phase: 'debrief'}, {...state, rulesVersion: '0.8.4'},
    {...state, publishedPolls: null}, {...state, turn: state.turn + 1}]) {
    assert.equal(territorialPlay(invalid, bundle), null);
  }
});

test('con caja justa se ahorra la tarea opcional, se respetan el perfil y la reserva final', () => {
  const state = finishEvent(newGame()), own = state.parties.P1;
  const visit = actionCost(state, bundle, 'P1', 'candidate', 'visit');
  const ad = actionCost(state, bundle, 'P1', state.selectedStaff[0], 'advertise');
  own.budget = visit.budget + ad.budget;
  const {plan} = check(state);
  assert.ok(Object.values(plan.staff).some(t => t.id === 'wait'));
  own.energy = visit.energy - 1;
  assert.equal(territorialPlay(state, bundle), null);
  own.energy = visit.energy;
  own.budget--;
  assert.equal(territorialPlay(state, bundle), null);
  own.budget++;
  state.turn = bundle.config.turns;
  state.publishedPolls.P1.turn = state.turn - 1;
  assert.equal(territorialPlay(state, bundle), null);
  check(state, territorialPlay(state, bundle, {reserveBudget: 0}));
  own.budget += bundle.config.negotiation.counterofferBudgetCost;
  check(state);
});

function localPoll(rows) {
  const state = finishEvent(newGame()), districts = state.publishedPolls.P1.districts;
  for (const entry of Object.values(districts)) entry.campaignReachAtLimit = true;
  for (const [id, kind, bp, against = 'P2'] of rows) {
    const district = bundle.provinces.districts.find(d => d.id === id);
    const votes = Math.round(districtTotals(bundle, district).candidateVotes * bp / 10000);
    districts[id].campaignReachAtLimit = false;
    districts[id].opportunity = {player: 'P1', present: true, seats: 1,
      attack: kind === 'attack' ? {votesNeeded: votes, against} : null,
      defense: kind === 'defense' ? {votesMargin: votes, against} : null};
  }
  return state;
}

test('descarta provincias saturadas, márgenes inviables, defensas sin ataque y rivales desconocidos', () => {
  const one = ['09', 'attack', 10];
  for (const rows of [[], [one], [one, ['08', 'attack', 1100]], [one, ['08', 'defense', 750]],
    [one, ['08', 'attack', 10, 'P1']], [['09', 'defense', 10], ['08', 'defense', 12]]]) {
    assert.equal(territorialPlay(localPoll(rows), bundle), null);
  }
  const {primary, secondary} = check(localPoll([one, ['08', 'defense', 50]]));
  assert.deepEqual(new Set([primary.kind, secondary.kind]), new Set(['attack', 'defense']));
});

test('con márgenes parecidos prefiere provincias con más escaños y rivales fuera de un posible pacto', () => {
  const state = localPoll([['09', 'attack', 40], ['08', 'attack', 42], ['28', 'attack', 42], ['46', 'attack', 30, 'P3']]);
  const {primary, secondary} = check(state);
  assert.deepEqual(new Set([primary.provinceId, secondary.provinceId]), new Set(['08', '28']));
  state.parties.P1.repeatCounts['visit:' + primary.provinceId] = 2;
  assert.notEqual(check(state).primary.provinceId, primary.provinceId);
});
