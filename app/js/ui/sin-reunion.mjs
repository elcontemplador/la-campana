import {firstPactTable} from './pact-rematch.mjs';
import {getNegotiationPreview} from '../core/negotiation.mjs';
import {dispatch} from '../core/engine.mjs';

// Only after the ending. One independent replay per interlocutor, removing
// just the last staff assignment and leaving every other command intact.
export function lastMeetings(end){
  if(end?.phase!=='ending'||end.rulesVersion!=='0.8.5'||!end.negotiation?.history.some(v=>v.proponent==='P1'))return [];
  let turn=0;
  const found=new Map();
  for(const [index,c] of end.commandLog.entries()){
    if(c.type!=='CONFIRM_PLAN')continue;
    turn++;
    for(const [actor,item] of Object.entries(c.plan.staff)){
      if(item.id==='mediate'&&end.electionResult.national.seatsByParty[item.target]>0)found.set(item.target,{target:item.target,turn,actor,index});
    }
  }
  return [...found.values()].sort((a,b)=>b.turn-a.turn);
}

// In Disputada another party may have had the first attempt. Replay those
// ballots too, stopping before our own proposal. A different winner, vote
// order or accepted exchange would make the comparison ambiguous.
function ownTable(end,source){
  let s=firstPactTable(end,source);
  const open=end.commandLog.findIndex(c=>c.type==='BEGIN_NEGOTIATION');
  const ours=end.commandLog.findIndex(c=>c.type==='PROPOSE');
  if(ours<=open)return null;
  for(const cmd of end.commandLog.slice(open+1,ours)){
    const step=dispatch(s,cmd,source);
    if(!step.ok||step.state.phase!=='negotiation')return null;
    s=step.state;
  }
  return s.negotiation.stage==='offer'&&s.negotiation.proponent==='P1'?s:null;
}
const level=t=>t.yes>=176?2:t.yes>t.no?1:0;
export function checkMeetings(end,source){
  const options=lastMeetings(end);
  if(!options.length)return [];
  const original=ownTable(end,source);
  if(!original)return [];
  const offer=end.negotiation.history.findLast(v=>v.proponent==='P1').offer;
  const before=getNegotiationPreview(original,source,offer,'yes');
  const results=[];
  for(const {target,turn,actor,index} of options){
    const commandLog=end.commandLog.slice();
    const c=structuredClone(commandLog[index]);
    c.plan.staff[actor]={id:'wait',target:null};
    commandLog[index]=c;
    // firstPactTable rejects illegal sequences and a different count.
    // In those cases we cannot isolate this decision from the election.
    let other;
    try{other=ownTable({...end,commandLog},source);}catch{continue;}
    if(!other||JSON.stringify(other.negotiation.exchanges)!==JSON.stringify(original.negotiation.exchanges))continue;
    const after=getNegotiationPreview(other,source,offer,'yes');
    results.push({turn,target,actor,offer:[...offer],before:before.totals,after:after.totals,
      withVote:before.votes[target],withoutVote:after.votes[target],
      changed:level(before.totals)!==level(after.totals),seats:original.electionResult.national.seatsByParty[target]});
  }
  return results.sort((a,b)=>Number(b.changed)-Number(a.changed)||
    Number(b.withVote!==b.withoutVote)-Number(a.withVote!==a.withoutVote)||b.seats-a.seats);
}
