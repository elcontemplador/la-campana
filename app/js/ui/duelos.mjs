import {resolveCampaignBundle} from '../core/campaign.mjs';
import {createGame, dispatch} from '../core/engine.mjs';
import {playerSeatOpportunity} from '../core/polls.mjs';
import {campaignOpportunities} from './preview.mjs';
import {canCampaignHere} from './strategy.mjs';
import {callForecast,callResult} from './llamadas.mjs';

function seatMargin(op, kind, bundle) {
  const margin = op?.[kind], votes = kind === 'attack' ? margin?.votesNeeded : margin?.votesMargin;
  if (!Number.isSafeInteger(votes) || votes < 1) return null;
  const rival = bundle.config.parties.find(p => p.id === margin.against && p.id !== 'P1');
  return {kind, votes, against: rival?.id ?? null, rivalName: rival?.name ?? null};
}

// Keep the target from the poll the player saw, never the party's hidden support.
// The two destinations on the map take precedence over a closer opposite margin.
export function duelPreview(state, sourceBundle, provinceId) {
  const poll = state?.publishedPolls?.P1;
  const op = poll?.districts?.[provinceId]?.opportunity;
  if (!['event','planning'].includes(state?.phase) || poll?.turn !== state.turn - 1
      || !op?.present || op.player !== 'P1') return null;
  const bundle = resolveCampaignBundle(sourceBundle, state);
  const province = bundle.provinces.districts.find(d => d.id === provinceId);
  if (!province || !canCampaignHere(bundle, provinceId)) return null;
  const suggested = campaignOpportunities(poll, bundle).find(d => d.provinceId === provinceId);
  const kind = suggested?.kind ?? ((op.attack?.votesNeeded ?? Infinity) <=
    (op.defense?.votesMargin ?? Infinity) ? 'attack' : 'defense');
  const margin = seatMargin(op, kind, bundle);
  const before = op.seats, target = kind === 'attack' ? before + 1 : before;
  if (!margin || !Number.isSafeInteger(before)
      || before < 0 || target < 1 || target > province.seats) return null;
  return {turn: state.turn, provinceId, provinceName: province.name, before, target, ...margin};
}

// Replaying a save is the only way to recover an older district publication.
// Cache the small public targets in memory only. Rematches can share a seed and
// command ids, so bind each target to the actual decisions up to that visit.
const targets = new Map();
function visitKey(state, index) {
  return JSON.stringify([state.bundleChecksum, state.seed, state.initialSetup, state.commandLog.slice(0, index + 1)]);
}
function remember(key, duel) {
  if (!targets.has(key) && targets.size >= 32) targets.delete(targets.keys().next().value);
  targets.set(key, duel);
}
function visitId(command) {
  const action = command?.plan?.candidate;
  return command?.type === 'CONFIRM_PLAN' && action?.id === 'visit' ? action.target : null;
}

function objectives(command,modern){
  if(command?.type!=='CONFIRM_PLAN')return [];
  const visit=visitId(command);
  const items=visit?[{provinceId:visit}]:[];
  if(modern)for(const task of Object.values(command.plan.staff||{})){
    if(task.id==='advertise'&&task.target!=='national'&&task.target&&
       !items.some(d=>d.provinceId===task.target))items.push({provinceId:task.target,channel:'ad'});
  }
  return items;
}

function publicTargets(before,command,sourceBundle){
  const modern=before.rulesVersion==='0.8.5';
  const duels=objectives(command,modern).map(d=>{
    const goal=duelPreview(before,sourceBundle,d.provinceId);
    return goal&&d.channel?{...goal,channel:d.channel}:goal;
  }).filter(Boolean);
  const old=before.publishedPolls?.P1;
  const districts=modern&&old?.turn===before.turn-1?Object.fromEntries(
    Object.entries(old.districts).map(([id,d])=>[id,d.opportunity?.seats])):null;
  return {duels,districts,turn:before.turn,call:modern?callForecast(before,command.plan,sourceBundle):null};
}

// Called only for accepted plans, while the preceding publication is still available.
export function recordVisit(before, after, sourceBundle) {
  const cmd=after?.commandLog?.at(-1);
  if(cmd?.type!=='CONFIRM_PLAN'||before?.phase!=='planning'||after.phase!=='debrief'||
     before.turn!==after.turn||before.revision+1!==after.revision||
     before.seed!==after.seed||before.bundleChecksum!==after.bundleChecksum)return;
  remember(visitKey(after,after.commandLog.length-1),publicTargets(before,cmd,sourceBundle));
}

// Rebuild cold publications in one pass ending before the last requested
// plan. A save contains decisions, never a hidden counterfactual or new data.
function publications(state,sourceBundle,lastOnly=false){
  const log=state.commandLog;
  if(!Array.isArray(log)||log.length>Math.min(250,sourceBundle.config.runtime.maxCommands))return [];
  const rows=[];
  for(const [index,command] of log.entries()){
    if(command.type!=='CONFIRM_PLAN'||lastOnly&&index!==log.length-1)continue;
    if(!lastOnly&&!objectives(command,state.rulesVersion==='0.8.5').length)continue;
    const key=visitKey(state,index);
    rows.push({index,key,value:targets.get(key)});
  }
  const missing=rows.filter(v=>!v.value);
  if(missing.length){
    let replay=createGame(resolveCampaignBundle(sourceBundle,state),state.seed,state.initialSetup),i=0;
    for(const row of missing){
      while(i<row.index){
        const next=dispatch(replay,log[i++],sourceBundle);
        if(!next.ok)return [];
        replay=next.state;
      }
      row.value=publicTargets(replay,log[row.index],sourceBundle);
      remember(row.key,row.value);
    }
  }
  return rows.map(v=>v.value).filter(Boolean);
}

function visitTargets(state,sourceBundle){
  const latest=new Map();
  for(const row of publications(state,sourceBundle))for(const duel of row.duels){
    const visits=(latest.get(duel.provinceId)?.visits||0)+(duel.channel?0:1);
    latest.set(duel.provinceId,{duel,visits});
  }
  return [...latest.values()].sort((a,b)=>b.duel.turn-a.duel.turn);
}

function compare(duel, op, source, bundle) {
  const after = op?.seats;
  if (!op?.present || op.player !== 'P1' || !Number.isSafeInteger(after) || after < 0) return null;
  // The next seat gained or lost is only relevant if it is the original target.
  // Margins vary our votes alone, holding every other party's votes constant.
  const kind = after === duel.target ? 'defense' : after === duel.target - 1 ? 'attack' : null;
  const margin = kind ? seatMargin(op, kind, bundle) : null;
  return {...duel, source, after, met: after >= duel.target, delta: after - duel.before, margin};
}

export function turnDuels(state,sourceBundle){
  const poll=state?.publishedPolls?.P1;
  if(state?.phase!=='debrief'||poll?.turn!==state.turn)return [];
  const row=publications(state,sourceBundle,true)[0];
  if(!row||row.turn!==state.turn)return [];
  const bundle=resolveCampaignBundle(sourceBundle,state);
  return row.duels.map(d=>compare(d,poll.districts?.[d.provinceId]?.opportunity,'poll',bundle)).filter(Boolean);
}

export function closingCall(state,sourceBundle){
  if(state?.phase!=='debrief'||state.rulesVersion!=='0.8.5'||
    !Object.values(state.commandLog?.at(-1)?.plan?.staff||{}).some(t=>t.id==='mediate'))return null;
  const row=publications(state,sourceBundle,true)[0];
  return row?.turn===state.turn?callResult(state,sourceBundle,row.call):null;
}

export function turnDuel(state,sourceBundle){
  if(!visitId(state?.commandLog?.at(-1)))return null;
  return turnDuels(state,sourceBundle).find(d=>!d.channel)??null;
}

// A coherent national score uses the same provincial allocations as the
// majority simulator. Restrict changes to districts where the player stands.
export function turnSwing(state,sourceBundle){
  if(state?.rulesVersion!=='0.8.5'||state.phase!=='debrief')return null;
  const poll=state.publishedPolls?.P1;
  if(!poll||poll.turn!==state.turn)return null;
  const row=publications(state,sourceBundle,true)[0];
  if(!row?.districts||row.turn!==state.turn)return null;
  const bundle=resolveCampaignBundle(sourceBundle,state);
  let before=0,after=0;
  const gain=[],loss=[];
  for(const p of bundle.provinces.districts){
    if(!canCampaignHere(bundle,p.id))continue;
    const a=row.districts[p.id],b=poll.districts[p.id]?.opportunity?.seats;
    if(![a,b].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=p.seats))return null;
    before+=a;after+=b;
    if(a!==b)(b>a?gain:loss).push({name:p.name,provinceId:p.id,before:a,after:b,delta:b-a});
  }
  gain.sort((a,b)=>b.delta-a.delta);
  loss.sort((a,b)=>a.delta-b.delta);
  return {before,after,delta:after-before,gain,loss};
}

export function finalDuels(state, sourceBundle, {revealed = false} = {}) {
  if (state?.phase !== 'ending' && !(state?.phase === 'election' && revealed === true)) return [];
  const counts = state.electionResult?.districts;
  if (!counts) return [];
  const bundle = resolveCampaignBundle(sourceBundle, state);
  const results = [];
  for (const {duel, visits} of visitTargets(state, sourceBundle)) {
    const district = bundle.provinces.districts.find(d => d.id === duel.provinceId);
    const count = counts[duel.provinceId];
    if (!district || !count?.seatsByParty || !count.partyVotes) continue;
    const op = playerSeatOpportunity(bundle, district, count, state.seed);
    const result = compare(duel, op, 'count', bundle);
    if (result) results.push({...result, visits});
  }
  return results;
}
