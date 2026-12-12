import {campaignDefinition,resolveCampaignBundle} from '../core/campaign.mjs';
import {allOffers,evaluateSupport} from '../core/negotiation.mjs';
import {pollChamber} from './mayorias.mjs';

const level=t=>t.yes>=176?2:t.yes>t.no?1:0;
const gap=t=>t.yes-t.no;
function publicTable(state,c,seats){
  const own=state.parties.P1;
  const parties=Object.fromEntries(c.parties.map(p=>[p.id,{
    positions:p.id==='P1'?{...own.positions}:{...p.positions},
    relations:p.id==='P1'?{...own.relations}:{P1:own.relations[p.id]}
  }]));
  return {initialSetup:state.initialSetup,commitments:state.commitments,
    electionResult:{national:{seatsByParty:seats}},parties};
}

// Revisit the programme shown at planning time with the closing poll and
// current relations. These remain hypothetical votes, even on the last day.
export function callForecast(before,plan,source){
  const calls=Object.values(plan.staff).filter(t=>t.id==='mediate');
  if(!calls.length||plan.candidate.id==='contrast'||new Set(calls.map(c=>c.target)).size!==1)return null;
  return callOptions(before,source,{maxCalls:calls.length}).find(o=>
    o.target===calls[0].target&&o.count===calls.length&&o.improvesBest)??null;
}
export function callResult(state,source,forecast){
  if(!forecast||state?.phase!=='debrief'||state.rulesVersion!=='0.8.5'||
    state.publishedPolls?.P1?.turn!==state.turn)return null;
  const seats=pollChamber(state,source);
  if(!seats?.[forecast.target]||!seats?.P1)return null;
  const bundle=resolveCampaignBundle(source,state);
  const review=evaluateSupport(publicTable(state,bundle.config,seats),bundle,'P1',forecast.offer,'yes');
  return {target:forecast.target,offer:forecast.offer,tally:review.totals,vote:review.votes[forecast.target],seats:seats[forecast.target]};
}

// Compare the exact same programme with and without today's calls. The only
// relations needed for a proposal of our own are those P1 can actually see.
// Use a single 350-seat poll. Do not mix six independently sampled medians.
export function callOptions(state,source,{maxCalls=1}={}){
  if(state?.phase!=='planning'||state.rulesVersion!=='0.8.5'||
      state.publishedPolls?.P1?.turn!==state.turn-1)return [];
  const bundle=resolveCampaignBundle(source,state),c=bundle.config,n=c.negotiation;
  if(campaignDefinition(bundle,state).objective.kind!=='government')return [];
  const seats=pollChamber(state,source);
  if(!seats?.P1||seats.P1>=176)return [];
  const order=n.seatTieOrder.filter(id=>seats[id]>0).sort((a,b)=>seats[b]-seats[a]);
  if(!n.playerFirstProposal&&order.indexOf('P1')>=n.rounds)return [];
  const own=state.parties.P1;
  const voters=c.parties.filter(p=>p.id!=='P1'&&seats[p.id]>0);
  const table=publicTable(state,c,seats);
  const parties=table.parties;
  const programmes=allOffers(c).filter(o=>c.topics.every((t,i)=>
    !state.commitments.includes(t.id)||o[i]>=n.commitmentMinUnits));
  const baseline=programmes.map(o=>evaluateSupport(table,bundle,'P1',o,'yes'));
  const best=baseline.map(v=>v.totals).sort((a,b)=>level(b)-level(a)||gap(b)-gap(a))[0];
  const gain=c.staffActions.find(a=>a.id==='mediate').effect.relation;
  const cap=c.resources.relation.max;
  const calls=Math.min(2,maxCalls,state.selectedStaff.filter(id=>!state.reservedStaff.includes(id)).length);
  const options=[];
  for(const p of voters){
    const from=own.relations[p.id];
    const found=new Set();
    for(let count=1;count<=calls;count++){
      if(from+(count-1)*gain>=cap)break;
      const to=Math.min(cap,from+gain*count);
      if(to<n.minRelationForAutomaticSupport)continue;
      parties.P1.relations[p.id]=parties[p.id].relations.P1=to;
      for(const row of baseline){
        if(row.votes[p.id]==='yes'||level(row.totals)===2)continue;
        const test=evaluateSupport(table,bundle,'P1',row.offer,'yes');
        const before=row.totals,after=test.totals;
        if(gap(after)<=gap(before)||gap(after)<gap(best))continue;
        const key=row.offer.join('')+test.votes[p.id];
        if(found.has(key))continue;
        found.add(key);
        options.push({target:p.id,name:p.name,from,to,count,offer:[...row.offer],
          before:{...before},after:{...after},was:row.votes[p.id],vote:test.votes[p.id],
          seats:seats[p.id],gain:level(after)-level(before),improvesBest:level(after)>level(best)||gap(after)>gap(best)});
      }
    }
    parties.P1.relations[p.id]=parties[p.id].relations.P1=from;
  }
  return options.sort((a,b)=>Number(b.improvesBest)-Number(a.improvesBest)||
    level(b.after)-level(a.after)||b.gain-a.gain||gap(b.after)-gap(a.after)||
    a.count-b.count||b.seats-a.seats||a.offer.join('').localeCompare(b.offer.join('')));
}

// A record of a conversation and today's actual voting forecast. No claim
// that the campaign meeting alone produced the eventual position.
export function knownPartners(state,preview){
  if(state?.phase!=='negotiation'||state.rulesVersion!=='0.8.5'||preview?.proponent!=='P1')return [];
  const talked=new Map();
  for(const e of state.timeline||[]){
    if(e.kind==='plan'&&e.actionId==='mediate'&&(!e.partyId||e.partyId==='P1')&&
       state.selectedStaff.includes(e.actorId)&&state.electionResult.national.seatsByParty[e.target]>0){
      const history=talked.get(e.target)||{count:0};
      talked.set(e.target,{count:history.count+1,turn:e.turn});
    }
  }
  return [...talked].map(([id,v])=>({id,...v,vote:preview.votes[id]}));
}
