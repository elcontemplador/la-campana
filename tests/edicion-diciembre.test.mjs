import test from 'node:test';
import assert from 'node:assert/strict';
import {bundle, command, newGame, playCampaign, finishEvent, freePlan} from './helpers.mjs';
import {replayUntil, campaignForks} from '../app/js/ui/otra-ruta.mjs';
import {pollChamber,tryMajority} from '../app/js/ui/mayorias.mjs';
import {meetingOptions} from '../app/js/ui/contactos.mjs';
import {exportGame, importGame} from '../app/js/storage/save.mjs';
import {firstPactTable} from '../app/js/ui/pact-rematch.mjs';
import {validatePlan} from '../app/js/core/engine.mjs';
function finish(state){
  let current=command(playCampaign(state),'BEGIN_NEGOTIATION');
  while(current.phase==='negotiation'){
    if(current.negotiation.stage==='offer') current=command(current,'PROPOSE',{offer:[2,2,1,1]});
    current=command(current,'VOTE',{vote:'yes'});
  }
  return current;
}
test('Un turno recupera exactamente el comienzo de la noticia, incluidas las tres intervenciones del debate',()=>{
  const start=newGame('campana-de-diciembre',{difficulty:'iniciacion'});
  let current=start;
  const checkpoints=[];
  while(current.phase==='event'){
    checkpoints.push(current);
    current=finishEvent(current);
    current=command(current,'CONFIRM_PLAN',{plan:freePlan(current)});
    current=command(current,'CONTINUE');
  }
  const end=finish(current);
  const original=exportGame(end,bundle);
  assert.equal(campaignForks(end).length,10);
  assert.equal(campaignForks(end).find(x=>x.debate).turn,6);
  assert.throws(()=>replayUntil(end,bundle,0));
  assert.throws(()=>replayUntil(end,bundle,11));
  assert.throws(()=>replayUntil(start,bundle,1));
  for (const n of [1,6,7,10]){
    const recovered=replayUntil(end,bundle,n);
    assert.deepEqual(recovered,checkpoints[n-1]);
  }
  const atTen=finishEvent(replayUntil(end,bundle,10));
  const plan=freePlan(atTen);
  plan.candidate={id:'visit',target:'28'};
  const last=command(atTen,'CONFIRM_PLAN',{plan});
  const fork=finish(command(last,'CONTINUE'));
  assert.notDeepEqual(fork.electionResult,end.electionResult);
  assert.deepEqual(firstPactTable(fork,bundle).electionResult,fork.electionResult);
  assert.deepEqual(importGame(exportGame(fork,bundle),bundle).state,fork);
  assert.equal(exportGame(end,bundle),original);
});
test('La reunión sustituye una sola tarea y enseña la suma del mapa sin comprometer un voto',()=>{
  const state=finishEvent(newGame('gabinete'));
  const plan=freePlan(state),original=structuredClone(plan);
  const [actor,other]=state.selectedStaff;
  const serialized=exportGame(state,bundle);
  const rows=meetingOptions(state,bundle,plan,actor);
  assert.equal(rows.length,5);
  for (const r of rows){
    assert.notEqual(r.target,'P1');
    assert.equal(r.draft.staff[actor].id,'mediate');
    assert.deepEqual(r.draft.staff[other],original.staff[other]);
    assert.deepEqual(r.draft.candidate,original.candidate);
    assert.deepEqual(r.check,validatePlan(state,r.draft,bundle));
    const seats=pollChamber(state,bundle);
    assert.equal(r.total,seats.P1+seats[r.target]);
    const played=command(state,'CONFIRM_PLAN',{plan:r.draft});
    const action=played.timeline.find(e=>e.actionId==='mediate'&&e.actorId===actor);
    assert.equal(action.target,r.target);
    assert.equal(action.changes.find(c=>c.stat==='relation')?.delta||0,r.effect.gain);
    assert.ok(r.agenda.question.length);
  }
  assert.equal(exportGame(state,bundle),serialized);
  assert.deepEqual(plan,original);
  assert.deepEqual(meetingOptions(state,bundle,plan,'unknown'),[]);
  const without=structuredClone(plan);delete without.staff[actor];
  assert.deepEqual(meetingOptions(state,bundle,without,actor),[]);
});
import {saveGame,loadGame} from '../app/js/storage/save.mjs';
import {recordCampaign,previousCampaign} from '../app/js/storage/history.mjs';
import {pactRoutes} from '../app/js/ui/propuestas.mjs';
import {allOffers,getNegotiationPreview} from '../app/js/core/negotiation.mjs';

test('La primera escritura tras recuperarse protege el único respaldo válido',()=>{
  const values=new Map();
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const original=newGame('recuperacion'),plan=finishEvent(original);
  assert.ok(saveGame(original,bundle,storage).ok);
  assert.ok(saveGame(plan,bundle,storage).ok);
  const key='la-campana-v085-slot-1';
  values.set(key,'{');
  const copy=new Map(values);
  const saved=loadGame(bundle,storage);
  assert.deepEqual(values,copy);
  assert.deepEqual(saved.state,original);
  assert.ok(saved.recovered);
  assert.ok(saveGame(plan,bundle,storage).ok);
  assert.equal(values.get('la-campana-v085-latest'),'1');
  values.set(key,'{');
  assert.deepEqual(loadGame(bundle,storage).state,original);
});
test('Un navegador que prohíbe el almacenamiento sigue admitiendo jugar y exportar el final',()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const end=finish(newGame('privado'));
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('Storage disabled')}});
    assert.equal(loadGame(bundle).error.code,'STORAGE_UNAVAILABLE');
    assert.equal(saveGame(end,bundle).ok,false);
    assert.equal(previousCampaign(end),null);
    assert.equal(recordCampaign(end).ok,false);
    assert.deepEqual(importGame(exportGame(end,bundle),bundle).state,end);
  }finally{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;}
});
test('La última reunión con el mismo socio no se cobra dos veces por orden de ejecución',()=>{
  let state=newGame();
  for(let turn=1;turn<=3;turn++){
    state=finishEvent(state);
    const plan=freePlan(state);plan.staff.S1={id:'mediate',target:'P3'};
    state=command(command(state,'CONFIRM_PLAN',{plan}),'CONTINUE');
  }
  state=finishEvent(state);
  assert.equal(state.parties.P1.relations.P3,4);
  for (const [a,b] of [['S1','S2'],['S2','S1']]){
    const plan=freePlan(state);plan.staff[a]={id:'mediate',target:'P3'};
    const row=meetingOptions(state,bundle,plan,b).find(r=>r.target==='P3');
    assert.equal(row.effect.gain,0);
  }
});
test('Propuestas con votantes distintos y al menos una salida ganadora cuando existe',()=>{
  for(const key of ['pactos-dic','prueba-abierta','mi-campana']){
    let s=newGame(key,{difficulty:'iniciacion'});
    while(s.phase!=='election'){
      s=finishEvent(s);const plan=freePlan(s);
      for(const id of Object.keys(plan.staff))plan.staff[id]={id:'mediate',target:id==='S1'?'P3':'P4'};
      s=command(command(s,'CONFIRM_PLAN',{plan}),'CONTINUE');
    }
    const table=command(s,'BEGIN_NEGOTIATION');
    const before=structuredClone(table);
    const rows=pactRoutes(table,bundle);
    assert.ok(rows.length&&rows.length<=3);
    assert.equal(new Set(rows.map(r=>r.signature)).size,rows.length);
    assert.equal(rows[0].concessions.length,0);
    const possible=allOffers(bundle.config).map(o=>getNegotiationPreview(table,bundle,o,'yes').totals);
    const rank=t=>t.yes>=176?2:t.yes>t.no?1:0;
    assert.equal(Math.max(...possible.map(rank)),Math.max(...rows.map(rank)));
    assert.deepEqual(table,before);
    for(const row of rows){
      const agreed=command(table,'PROPOSE',{offer:row.offer});
      assert.deepEqual(agreed.negotiation.offer,row.offer);
    }
  }
});

test('El ensayo de pactos usa solo el mapa publicado, y sus 350 escaños son coherentes',()=>{
  const state=finishEvent(newGame('la-suma'));
  const seats=pollChamber(state,bundle);
  assert.equal(Object.values(seats).reduce((a,b)=>a+b,0),350);
  assert.equal(seats.P1,Object.values(state.publishedPolls.P1.districts).reduce((sum,d)=>sum+d.opportunity.seats,0));
  const altered=structuredClone(state);
  delete altered.parties;
  delete altered.publishedPolls.P1.projection;
  altered.electionResult={national:{seatsByParty:{P1:350}}};
  assert.deepEqual(pollChamber(altered,bundle),seats);
  altered.phase='election';
  assert.equal(pollChamber(altered,bundle),null);
  const hypothetical={P1:132,P2:164,P3:34,P4:20};
  assert.deepEqual(tryMajority(hypothetical,{P1:'no',P3:'yes'}),{yes:166,no:184,abstain:0,first:false,second:false,missing:10});
  assert.deepEqual(tryMajority(hypothetical,{P3:'yes',P4:'abstain'}),{yes:166,no:164,abstain:20,first:false,second:true,missing:10});
  assert.equal(tryMajority({P1:175,P2:175}).second,false);
  assert.equal(tryMajority({P1:176,P2:174}).first,true);
  assert.equal(tryMajority({P1:113,P2:238}),null);
});

import {challengeTable} from '../app/js/ui/reto.mjs';
test('Reto exprés · 132 escaños, dos programas y una abstención decisiva',()=>{
  const table=challengeTable(bundle),base=exportGame(table,bundle);
  assert.equal(table.electionResult.national.seatsByParty.P1,132);
  assert.equal(table.commandLog.filter(c=>c.type==='CONFIRM_PLAN').length,10);
  assert.deepEqual(importGame(base,bundle).state,table);
  const routes=pactRoutes(table,bundle);
  assert.equal(routes.length,2);
  assert.deepEqual(routes.map(r=>[r.yes,r.no,r.abstain]),[[166,184,0],[166,164,20]]);
  assert.deepEqual(routes[1].concessions.map(t=>t.name),['Vivienda']);
  for(const [index,route] of routes.entries()){
    let s=command(table,'PROPOSE',{offer:route.offer});
    s=command(s,'VOTE',{vote:'yes'});
    assert.equal(s.negotiation.ballot,2);
    s=command(s,'VOTE',{vote:'yes'});
    if(index===1){
      assert.equal(s.outcome.type,'government');
      assert.equal(s.parties.P1.reputation,table.parties.P1.reputation-4);
    }else assert.notEqual(s.negotiation.proponent,'P1');
  }
  table.parties.P1.budget=0;
  assert.equal(exportGame(challengeTable(bundle),bundle),base);
});
