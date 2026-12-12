import {allocateDistrict,districtTotals} from '../core/polls.mjs';
import {distribute} from '../core/utils.mjs';
import {resolveCampaignBundle} from '../core/campaign.mjs';

// The six separate medians need not add up to 350. Use the same public
// provincial snapshot as the map to get one coherent hypothetical chamber.
export function pollChamber(state,source){
  if(state?.rulesVersion!=='0.8.5'||!['event','planning','debrief'].includes(state.phase))return null;
  const poll=state.publishedPolls?.P1;
  if(!poll?.districts)return null;
  const bundle=resolveCampaignBundle(source,state);
  const seats=Object.fromEntries(bundle.config.parties.map(p=>[p.id,0]));
  for(const d of bundle.provinces.districts){
    const values=poll.districts[d.id]?.values;
    if(!values)return null;
    const centers=Object.fromEntries(Object.entries(values).map(([id,v])=>[id,v.center]));
    const votes=distribute(districtTotals(bundle,d).candidateVotes,centers);
    const result=allocateDistrict(bundle,d,votes,state.seed);
    for(const [id,n] of Object.entries(result.seatsByParty))seats[id]+=n;
  }
  return Object.values(seats).reduce((a,b)=>a+b,0)===350?seats:null;
}

export function tryMajority(seats,assumptions={}){
  if(!seats||!Number.isInteger(seats.P1))return null;
  const totals={yes:seats.P1,no:0,abstain:0};
  for(const [id,n] of Object.entries(seats)){
    if(!Number.isInteger(n)||n<0)return null;
    if(id==='P1')continue;
    const vote=['yes','abstain'].includes(assumptions[id])?assumptions[id]:'no';
    totals[vote]+=n;
  }
  const {yes,no,abstain}=totals;
  if(yes+no+abstain!==350)return null;
  return {...totals,first:yes>=176,second:yes>no,missing:Math.max(0,176-yes)};
}
