import {createGame,dispatch} from '../core/engine.mjs';
import {checksum} from '../core/utils.mjs';
import {snapshotOf} from '../storage/save.mjs';
import {challenge132} from './reto-132.mjs';

// A playable position from the standard campaign. The game must reproduce
// every decision and the original parliamentary table before anyone can play.
let opening;
export function challengeTable(bundle){
  if(opening?.bundle===bundle)return structuredClone(opening.state);
  const {seed,setup,commands,checksum:expected}=challenge132;
  let state=createGame(bundle,seed,structuredClone(setup));
  for (const command of commands){
    const step=dispatch(state,structuredClone(command),bundle);
    if(!step.ok)throw Error('No se pudo reconstruir la campaña del reto.');
    state=step.state;
  }
  if(state.phase!=='negotiation'||state.negotiation.proponent!=='P1'||
      state.negotiation.stage!=='offer'||checksum(snapshotOf(state))!==expected)
    throw Error('Esta edición no corresponde al reto de los 132 escaños.');
  opening={bundle,state};
  return structuredClone(state);
}
