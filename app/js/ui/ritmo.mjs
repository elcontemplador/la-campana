import {actionCost,validatePlan} from '../core/actions.mjs';
import {resolveCampaignBundle} from '../core/campaign.mjs';
import {actionRepeatPercent} from '../core/action-yield.mjs';
import {canCampaignHere,suggestedVisit} from './strategy.mjs';
import {districtTotals} from '../core/polls.mjs';
import {duelPreview} from './duelos.mjs';
import {campaignOpportunities} from './preview.mjs';
import {suggestCampaignPlan} from './play.mjs';

export const waitingTeam = state => Object.fromEntries(state.selectedStaff
  .filter(id=>!state.reservedStaff.includes(id)).map(id=>[id,{id:'wait',target:null}]));

// The other campaigns are already on the map. Only react to yesterday's
// public visits and a close, attainable contest with that very opponent.
export function contestedDistrict(state,source){
  if(state.rulesVersion!=='0.8.5'||state.turn<=1||state.phase!=='planning')return null;
  const bundle=resolveCampaignBundle(source,state),poll=state.publishedPolls.P1;
  const targets=[];
  for(const e of state.timeline){
    if(e.turn!==state.turn-1||e.kind!=='rival'||e.actionId!=='visit'||e.partyId==='P1')continue;
    if(poll.districts[e.target]?.campaignReachAtLimit)continue;
    const d=duelPreview(state,bundle,e.target);
    if(!d||d.against!==e.partyId)continue;
    const p=bundle.provinces.districts.find(p=>p.id===e.target);
    const margin=d.votes*10000/districtTotals(bundle,p).candidateVotes;
    if(margin>bundle.config.polls.defaultNoiseBp)continue;
    targets.push({...d,margin});
  }
  return targets.sort((a,b)=>a.margin-b.margin)[0]??null;
}

export function nextDistrict(state,source) {
  const bundle=resolveCampaignBundle(source,state),poll=state.publishedPolls.P1;
  const previous=state.lastVisitedProvince||state.focusProvince;
  const fallback=()=>suggestedVisit(poll,bundle,previous)?.provinceId||state.focusProvince;
  if(state.rulesVersion!=='0.8.5')return fallback();
  if(state.turn===1)return state.initialSetup.province;
  const options=campaignOpportunities(poll,bundle);
  const fresh=d=>!state.parties.P1.repeatCounts['visit:'+d.provinceId];
  const threat=contestedDistrict(state,bundle);
  const own=state.parties.P1;
  const ally=d=>own.relations[d.against]>=1&&bundle.config.topics.filter(t=>
    own.positions[t.id]!==bundle.config.parties.find(p=>p.id===d.against)?.positions[t.id]).length<=2;
  const best=(threat&&fresh(threat)?threat:null)||options.find(d=>fresh(d)&&!ally(d))
    ||options.find(fresh)||options.find(d=>d.provinceId!==previous);
  return best?.provinceId||fallback();
}

// Only for a fresh draft. Explicit actions always take precedence, including
// the player's right to take a risk with the last coins or a tired candidate.
export function openingPlan(state,source,{provinceId,reserveBudget=null}={}) {
  if(state.rulesVersion!=='0.8.5'||state.phase!=='planning'||state.turn===1)
    return suggestCampaignPlan(state,source,{provinceId,reserveBudget});
  const bundle=resolveCampaignBundle(source,state),{config:c}=bundle,own=state.parties.P1;
  const remaining=c.turns-state.turn;
  const province=canCampaignHere(bundle,provinceId)?provinceId:nextDistrict(state,source);
  const cost=id=>actionCost(state,bundle,'P1','candidate',id);
  const visit=cost('visit'),media=cost('interview'),funds=cost('fundraise');
  const reserve=reserveBudget??(remaining<=2?c.negotiation.counterofferBudgetCost:0);
  const next=remaining?Math.min(visit.budget,media.budget):0;
  const previous=state.commandLog.findLast(e=>e.type==='CONFIRM_PLAN')?.plan?.candidate.id;
  const reads=own.repeatCounts.interview||0;
  const firstCheap=actionRepeatPercent('interview',reads,c)>=60;
  const debate=bundle.content.events.find(e=>e.id==='E07')?.turn;
  const saveForDebate=state.turn<debate&&state.turn>=debate-2&&own.readiness<=3&&!(state.turn===debate-2&&own.readiness===3&&state.selectedStaff.length>state.reservedStaff.length);
  const poll=state.publishedPolls.P1;
  const race=poll.projection.P1.median-Math.max(...c.parties.filter(p=>p.id!=='P1').map(p=>poll.projection[p.id].median));
  const duel=duelPreview(state,bundle,province);
  const hit=state.timeline.some(e=>e.turn===state.turn-1&&e.kind==='rival'&&e.actionId==='contrast'&&e.target==='P1');
  const threat=contestedDistrict(state,bundle);
  const respond=threat&&threat.provinceId===province&&!own.repeatCounts['visit:'+province];
  const tightLead=race>0&&duel?.kind==='defense'&&own.repeatCounts['visit:'+province]===undefined;
  const fresh=firstCheap&&own.readiness>0&&!saveForDebate&&previous!=='interview'
    &&(hit||!respond&&!tightLead&&(race<=0||previous==='visit'&&duel?.kind==='attack'));
  const chase=firstCheap&&state.turn>=debate&&race<0&&previous==='interview'&&own.readiness>0&&!respond;
  const lastMedia=remaining===0&&firstCheap&&own.readiness>0&&!respond;
  const stretch=own.budget<visit.budget+Math.max(next,reserve);
  const minEnergy=Math.min(visit.energy,media.energy);
  const recovery=c.resources.energy.recovery;
  const energyTomorrow=own.energy-minEnergy+recovery;
  const canRest=remaining>=2&&own.energy<c.support.energyLowBelow&&own.budget>=media.budget;
  const fundsEffect=c.candidateActions.find(a=>a.id==='fundraise').effect;
  const needCash=own.budget<media.budget+next+reserve||
    (remaining>=2&&own.budget<visit.budget*2+reserve&&(own.repeatCounts.fundraise||0)<fundsEffect.abuseAfter);
  const needBreather=remaining>0&&energyTomorrow<minEnergy;
  const staff=waitingTeam(state);
  const candidates=[];
  // Avoid falling into a cash shortfall with no energy left to fundraise.
  if(remaining>0&&needCash){
    if(own.energy>=funds.energy&&(remaining>=2||own.energy-funds.energy+recovery>=minEnergy))
      candidates.push('fundraise');
    else if(remaining>=2)candidates.push('rest');
  }
  if(canRest||needBreather)candidates.push('rest');
  if(fresh||chase||lastMedia||stretch)candidates.push('interview');
  candidates.push('visit','interview');
  // If neither campaign action fits the final turn, only a real negotiation
  // expense can justify a final collection. A manual collection is always legal.
  if(remaining||reserve&&own.budget<reserve+c.negotiation.secondBallotRevisionCost&&
      (own.repeatCounts.fundraise||0)<fundsEffect.abuseAfter)candidates.push('fundraise');
  candidates.push('rest');
  for(const id of candidates){
    const candidate={id,target:id==='visit'?province:id==='interview'?'national':null};
    if(!validatePlan(state,{candidate,staff},bundle).ok)continue;
    return suggestCampaignPlan(state,source,{candidate,provinceId:province,reserveBudget});
  }
  return suggestCampaignPlan(state,source,{provinceId:province,reserveBudget});
}
