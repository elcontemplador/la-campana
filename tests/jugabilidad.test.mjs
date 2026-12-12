import test from 'node:test';
import assert from 'node:assert/strict';
import {bundle,newGame,command,finishEvent,freePlan} from './helpers.mjs';
import {validatePlan} from '../app/js/core/engine.mjs';
import {campaignCommitments} from '../app/js/core/campaign.mjs';
import {exportGame} from '../app/js/storage/save.mjs';
import {dailyPlans,samePlan} from '../app/js/ui/planes-del-dia.mjs';
import {nextDistrict,openingPlan} from '../app/js/ui/ritmo.mjs';
import {pollChamber} from '../app/js/ui/mayorias.mjs';
import {turnSwing,turnDuels,recordVisit,closingCall} from '../app/js/ui/duelos.mjs';
import {replyCost,tomorrow,replyOutcome} from '../app/js/ui/coste-manana.mjs';
import {bargaining} from '../app/js/ui/regateo.mjs';
import {pactRoutes} from '../app/js/ui/propuestas.mjs';
import {challengeTable} from '../app/js/ui/reto.mjs';
import {lastMeetings,checkMeetings} from '../app/js/ui/sin-reunion.mjs';

const base={partyIdentity:'azul',difficulty:'iniciacion',campaignScenario:'abierta'};
const start=()=>newGame('rutas-diciembre-1',{...base,name:'Álex Prado',positions:bundle.config.partyIdentities.find(p=>p.id==='azul').positions,commitments:campaignCommitments(bundle,base)});
const draft=s=>openingPlan(s,bundle,{provinceId:nextDistrict(s,bundle)}).plan;
const campaign=[];
function at(t){
  if(!campaign[1])campaign[1]=finishEvent(start());
  for(let turn=1;turn<t;turn++){
    if(campaign[turn+1])continue;
    const s=campaign[turn];
    campaign[turn+1]=finishEvent(command(command(s,'CONFIRM_PLAN',{plan:draft(s)}),'CONTINUE'));
  }
  return campaign[t];
}

test('El primer turno sigue siendo sencillo y las alternativas solo usan información pública',()=>{
  const first=at(1);
  assert.deepEqual(dailyPlans(first,bundle),[]);
  assert.equal(draft(first).candidate.target,first.initialSetup.province);
  const s=at(2),copy=structuredClone(s);
  const forbidden=()=>{throw Error('dato no publicado');};
  const own=Object.create(s.parties.P1,{campaignDelta:{get:forbidden}});
  const masked=Object.create(s,{parties:{value:{P1:own}},electionResult:{get:forbidden}});
  assert.deepEqual(dailyPlans(masked,bundle),dailyPlans(s,bundle));
  assert.deepEqual(dailyPlans({...s,rulesVersion:'0.8.4'},bundle),[]);
  assert.deepEqual(dailyPlans({...s,publishedPolls:{P1:{...s.publishedPolls.P1,turn:2}}},bundle),[]);
  assert.deepEqual(s,copy);
});
test('En cada turno hay dos planes distintos o ninguno, legales y sin gastar la reserva',()=>{
  for(let turno=2;turno<=10;turno++){
    const s=at(turno);
    for(const reserveBudget of [0,4,99]){
      const options=dailyPlans(s,bundle,{reserveBudget});
      assert.ok([0,2].includes(options.length));
      if(!options.length)continue;
      assert.ok(!samePlan(options[0].plan,options[1].plan));
      for(const row of options){
        const valid=validatePlan(s,row.plan,bundle);
        assert.equal(valid.ok,true);
        assert.deepEqual(row.cost,valid.cost);
        assert.ok(!row.cost.budget||row.cost.budget+reserveBudget<=s.parties.P1.budget);
      }
    }
  }
  const s=structuredClone(at(2));
  s.reservedStaff=['S1'];
  const options=dailyPlans(s,bundle);
  assert.ok(options.length);
  for(const row of options)assert.deepEqual(Object.keys(row.plan.staff),['S2']);
});
test('La reunión y la gira se excluyen y el mismo acuerdo se vuelve a estimar al cierre',async()=>{
  const s=at(2);
  const [a,b]=dailyPlans(s,bundle);
  assert.deepEqual([a.kind,b.kind],['pact','tour']);
  assert.ok(!Object.values(b.plan.staff).some(t=>t.id==='mediate'));
  assert.equal(a.call.after.yes-a.call.before.yes,a.call.seats);
  assert.equal(a.call.vote,'yes');
  const end=command(s,'CONFIRM_PLAN',{plan:a.plan});
  recordVisit(s,end,bundle);
  const reaction=closingCall(end,bundle);
  assert.equal(reaction.seats,pollChamber(end,bundle)[a.call.target]);
  assert.equal(reaction.vote,'yes');
  assert.deepEqual(reaction.offer,a.call.offer);
  assert.equal(reaction.tally.yes,168);
  assert.equal(a.call.after.yes,165);
  assert.equal(Object.values(reaction.tally).reduce((a,b)=>a+b),350);
  const cold=await import('../app/js/ui/duelos.mjs?reunion');
  assert.deepEqual(cold.closingCall(end,bundle),reaction);
  assert.equal(closingCall(s,bundle),null);
});
test('Visita y anuncio conservan sus dos objetivos al recuperar la partida',async()=>{
  const s=at(2),b=dailyPlans(s,bundle)[1];
  const end=command(s,'CONFIRM_PLAN',{plan:b.plan});
  recordVisit(s,end,bundle);
  const duels=turnDuels(end,bundle);
  assert.deepEqual(duels.map(d=>d.provinceId),[b.primary.provinceId,b.secondary.provinceId]);
  assert.equal(duels[1].channel,'ad');
  assert.equal(closingCall(end,bundle),null);
  const swing=turnSwing(end,bundle);
  assert.equal(swing.before,pollChamber(s,bundle).P1);
  assert.equal(swing.after,pollChamber(end,bundle).P1);
  assert.equal(swing.delta,[...swing.gain,...swing.loss].reduce((n,d)=>n+d.delta,0));
  const cold=await import('../app/js/ui/duelos.mjs?gira');
  assert.deepEqual(cold.turnDuels(end,bundle),duels);
  assert.deepEqual(cold.turnSwing(end,bundle),swing);
});
test('Solo hay réplica si hubo ataque y el coste respeta el mínimo de relación',()=>{
  const s=structuredClone(at(4));
  const [a,b]=dailyPlans(s,bundle);
  assert.deepEqual([a.kind,b.kind],['reply','media']);
  const target=a.plan.candidate.target;
  assert.ok(s.timeline.some(e=>e.kind==='rival'&&e.partyId===target&&e.target==='P1'&&e.actionId==='contrast'&&e.turn===3));
  const accepted=command(s,'CONFIRM_PLAN',{plan:a.plan});
  const real=accepted.timeline.find(t=>t.turn===4&&t.kind==='plan'&&t.actionId==='contrast');
  assert.match(replyOutcome(real),/Ganas alcance y tu rival lo pierde/);
  assert.match(replyOutcome({...real,changes:[{stat:'support',partyId:'P1',requested:-55,delta:-55}]}),/contra ti/);
  assert.equal(replyOutcome({actionId:'visit'}),'');
  assert.equal(replyCost(s,bundle,a.plan).drop,2);
  s.parties.P1.relations[target]=bundle.config.resources.relation.min;
  assert.equal(replyCost(s,bundle,a.plan).drop,0);
  assert.equal(replyCost(s,bundle,b.plan),null);
  s.timeline=s.timeline.filter(e=>!(e.turn===3&&e.actionId==='contrast'));
  assert.ok(!dailyPlans(s,bundle).some(d=>d.kind==='reply'));
});
test('Aviso de recursos para el cierre, sin inventar un turno once',()=>{
  const s=structuredClone(at(9));
  Object.assign(s.parties.P1,{budget:7,energy:44});
  const p=freePlan(s);
  p.candidate={id:'interview',target:'national'};
  const future=tomorrow(s,bundle,p);
  assert.equal(future.budget,3);assert.equal(future.energy,42);
  assert.match(future.warning,/último turno/);
  const prev=tomorrow(s,bundle,freePlan(s));
  assert.equal(prev.warning,'');
  assert.equal(tomorrow(at(10),bundle,draft(at(10))),null);
  assert.ok(['visit','interview'].includes(draft(at(10)).candidate.id));
});
test('En el reto un reparto en tres pasos coincide con el coste y la votación reales',()=>{
  const s=challengeTable(bundle),before=exportGame(s,bundle);
  const options=pactRoutes(s,bundle);
  assert.deepEqual(options[0].offer,[3,3,0,0]);
  assert.deepEqual(options.map(x=>x.level),[0,1]);
  let offer=options[0].offer;
  for(const [from,to] of [[0,2],[1,3],[0,3]]){
    const t=bargaining(s,bundle,offer);
    const step=t.moves.find(m=>m.from===from&&m.to===to);
    assert.ok(step);
    assert.equal(step.offer.reduce((a,b)=>a+b),6);
    offer=step.offer;
  }
  const t=bargaining(s,bundle,offer);
  assert.equal(t.cost,4);
  assert.deepEqual(t.current.totals,{yes:166,no:164,abstain:20});
  assert.equal(exportGame(s,bundle),before);
  let result=command(s,'PROPOSE',{offer});
  assert.equal(bargaining(result,bundle,offer),null);
  for(let n=0;n<2;n++)result=command(result,'VOTE',{vote:'yes'});
  assert.equal(result.outcome.type,'government');
  assert.equal(s.parties.P1.reputation-result.parties.P1.reputation,t.cost);
  assert.deepEqual(result.negotiation.history[1].totals,t.current.totals);
});
test('Una sola reunión puede cambiar una mayoría. La prueba respeta el final guardado',()=>{
  const table=command(at(11),'BEGIN_NEGOTIATION');
  assert.deepEqual(lastMeetings(table),[]);
  const choice=pactRoutes(table,bundle).find(r=>r.level===2);
  const result=command(command(table,'PROPOSE',{offer:choice.offer}),'VOTE',{vote:'yes'});
  const before=exportGame(result,bundle);
  const calls=checkMeetings(result,bundle);
  assert.equal(calls.length,2);
  assert.equal(calls[0].turn,2);
  assert.deepEqual(calls[0].before,{yes:183,no:167,abstain:0});
  assert.deepEqual(calls[0].after,{yes:136,no:167,abstain:47});
  assert.equal(calls[1].changed,false);
  assert.equal(exportGame(result,bundle),before);
});

test('Si abre otra candidatura se reproducen sus votaciones antes de evaluar tu programa',()=>{
  const mode={partyIdentity:'morado',difficulty:'normal',campaignScenario:'abierta'};
  let s=newGame('rutas-diciembre-3',{...mode,name:'Álex Prado',positions:bundle.config.partyIdentities.find(p=>p.id==='morado').positions,commitments:campaignCommitments(bundle,mode)});
  while(s.phase!=='election'){
    s=finishEvent(s);
    s=command(command(s,'CONFIRM_PLAN',{plan:draft(s)}),'CONTINUE');
  }
  s=command(s,'BEGIN_NEGOTIATION');
  assert.equal(s.negotiation.proponent,'P2');
  while(s.phase==='negotiation'){
    if(s.negotiation.stage==='offer')s=command(s,'PROPOSE',{offer:[2,2,0,2]});
    s=command(s,'VOTE',{vote:s.negotiation.proponent==='P1'?'yes':'no'});
  }
  const saved=exportGame(s,bundle);
  const meetings=checkMeetings(s,bundle);
  assert.equal(meetings.length,2);
  assert.deepEqual(meetings[0].before,{yes:175,no:175,abstain:0});
  assert.deepEqual(meetings[0].before,s.negotiation.history[2].totals);
  assert.equal(exportGame(s,bundle),saved);
});
