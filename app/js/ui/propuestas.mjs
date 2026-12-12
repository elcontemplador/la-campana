import {allOffers,getNegotiationPreview} from '../core/negotiation.mjs';
import {resolveCampaignBundle} from '../core/campaign.mjs';
import {suggestPactOffers} from './play.mjs';

// Compare only legal offers at the player's open table. Preserve a safe baseline.
// A different distribution with the same vote and no other gain is not a new route.
export function pactRoutes(state,source){
  const n=state?.negotiation;
  if(state?.phase!=='negotiation'||n.proponent!=='P1'||n.stage!=='offer')return [];
  if(state.rulesVersion!=='0.8.5')return suggestPactOffers(state,source);
  const bundle=resolveCampaignBundle(source,state),{topics,negotiation}=bundle.config;
  const seats=state.electionResult.national.seatsByParty;
  const voters=bundle.config.parties.filter(p=>p.id!=='P1'&&seats[p.id]>0);
  const ideal=topics.map(t=>state.commitments.includes(t.id)?negotiation.maxUnitsPerTopic:0);
  const list=allOffers(bundle.config).map(offer=>{
    const view=getNegotiationPreview(state,source,offer,'yes');
    const {yes,no,abstain}=view.totals;
    const concessions=topics.filter((t,i)=>state.commitments.includes(t.id)&&offer[i]<negotiation.commitmentMinUnits);
    const signature=voters.map(p=>view.votes[p.id]).join('|');
    const distance=ideal.reduce((sum,n,i)=>sum+Math.abs(n-offer[i]),0);
    return {offer,id:offer.join('-'),yes,no,abstain,signature,concessions,distance,view,
      level:yes>=176?2:yes>no?1:0};
  });
  // Lead with the actual manifesto. A coalition-friendly allocation used to
  // be chosen silently, even when moving a unit changed a party's vote.
  const base=list.find(item=>item.id===ideal.join('-'));
  if(!base)return [];
  const choices=[{...base,label:'Tu programa original'}];
  const rank=(a,b)=>b.level-a.level||a.concessions.length-b.concessions.length||
      (b.yes-b.no)-(a.yes-a.no)||b.yes-a.yes||a.distance-b.distance||a.id.localeCompare(b.id);
  const better=list.filter(row=>row.level>base.level||row.level===base.level&&
      (row.yes-row.no>base.yes-base.no||row.yes>base.yes)).sort(rank);
  const pick=better[0];
  function add(row){
    const partner=voters.find(p=>row.view.votes[p.id]==='yes'&&base.view.votes[p.id]!=='yes')||
      voters.find(p=>row.view.votes[p.id]==='abstain'&&base.view.votes[p.id]==='no');
    if(!partner||choices.some(c=>c.signature===row.signature))return;
    const verb=row.view.votes[partner.id]==='yes'?'Sumar al ':'Buscar la abstención del ';
    choices.push({...row,label:verb+partner.name,partner:partner.id});
  }
  if(pick)add(pick);
  const protectedRoute=pick?.concessions.length&&list.filter(row=>!row.concessions.length&&
    !choices.some(c=>row.signature===c.signature)&&row.level>=base.level&&
    (row.yes-row.no>base.yes-base.no||row.yes>base.yes)).sort(rank)[0];
  if(protectedRoute)add(protectedRoute);
  const other=choices.length<3&&list.filter(row=>!choices.some(c=>row.signature===c.signature||
      row.yes<=c.yes&&row.no>=c.no&&c.concessions.length<=row.concessions.length)
    &&row.level>=base.level&&row.yes>=base.yes&&row.no<=base.no&&
    row.concessions.length<=base.concessions.length).sort(rank)[0];
  if(other)add(other);
  return choices;
}
