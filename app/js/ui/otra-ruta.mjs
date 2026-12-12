import {createGame,dispatch} from '../core/engine.mjs';
import {selectBundle} from '../core/bundles.mjs';

// Each CONTINUE is a real transition. The final CONTINUE opens the count.
// A televised debate may have several CHOOSE_OPTION commands on the same day.
export function campaignForks(state){
  if(state?.phase!=='ending'||!Array.isArray(state.commandLog))return [];
  const paths=[];
  let start=0;
  for(const [index,cmd] of state.commandLog.entries()){
    if(cmd.type!=='CONTINUE')continue;
    const turn=paths.length+1;
    const event=state.timeline.find(entry=>entry.kind==='event'&&entry.turn===turn);
    const plan=state.commandLog.slice(start,index).find(c=>c.type==='CONFIRM_PLAN');
    if(!plan||!event)return [];
    paths.push({turn,start,title:event.eventId==='E07'?'El debate nacional':event.title,
      debate:event.eventId==='E07',action:{...plan.plan.candidate}});
    start=index+1;
  }
  return paths;
}
export function replayUntil(finished,bundle,turn,onPlan){
  const fork=campaignForks(finished).find(f=>f.turn===turn);
  if(!fork)throw new Error('Elige un turno de una campaña terminada.');
  const rules=selectBundle(bundle,finished);
  let current=createGame(rules,finished.seed,finished.initialSetup);
  for(const cmd of finished.commandLog.slice(0,fork.start)){
    const result=dispatch(current,cmd,rules);
    if(!result.ok)throw new Error('No se pudo reconstruir la decisión anterior.');
    if(cmd.type==='CONFIRM_PLAN')onPlan?.(current,result.state,rules);
    current=result.state;
  }
  if(current.phase!=='event'||current.turn!==turn||current.bundleChecksum!==finished.bundleChecksum)
    throw new Error('Este turno no se puede recuperar en esta edición.');
  return current;
}
