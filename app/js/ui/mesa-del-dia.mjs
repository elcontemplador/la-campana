import {replyCost,tomorrow} from './coste-manana.mjs';
import {samePlan} from './planes-del-dia.mjs';
import {duelPreview} from './duelos.mjs';

const vote={yes:'sí',abstain:'abstención',no:'no'};
const short=name=>name?.replace(/^Partido /,'');
const topicList=(c,offer)=>c.topics.map((t,i)=>offer[i]?t.name+' '+offer[i]:null).filter(Boolean).join(' · ');
const headline=(kind,o,h)=>({
  tour:'Disputar dos provincias',
  pact:'Llamar al '+short(o.call?.name),
  reply:'Responder al '+short(h.party(o.plan.candidate.target)?.name),
  rest:'Recuperar energía',
  fundraise:'Llenar la caja',
  media:'Defender tu programa',
  visit:'Visitar '+h.district(o.plan.candidate.target)?.name,
  broadcast:'Ocupar las ondas'
})[kind];

export function dilemma(rows,h){
  if(!rows.length)return '';
  const [a,b]=rows;
  if(a.kind==='pact')return '¿Llamas al '+short(a.call.name)+' o '+(b.kind==='tour'?'disputas dos provincias?':
    b.kind==='visit'?'sales de visita?':'sales en medios?');
  if(['rest','fundraise'].includes(a.kind)&&b.kind==='reply')return '¿'+(a.kind==='rest'?'Descansas':'Recaudas')+' o respondes al '+short(h.party(b.plan.candidate.target)?.name)+'?';
  if(a.kind==='rest')return '¿Reservas fuerzas o sales hoy?';
  if(a.kind==='fundraise')return '¿Recaudas ahora o sales hoy?';
  if(a.kind==='reply')return 'El '+short(h.party(a.plan.candidate.target)?.name)+' te ha señalado. ¿Le respondes?';
  if(a.kind==='tour'&&b.kind==='broadcast')return '¿Dos provincias o una campaña en medios?';
  if(a.kind==='tour')return '¿Dónde concentras la campaña?';
  return '¿A pie de calle o en los medios?';
}

export function callLine(row){
  const yes=row.after.yes!==row.before.yes;
  const field=yes?'yes':'no';
  return (yes?'Síes ':'Noes ')+row.before[field]+' → '+row.after[field]+
    (row.after.yes>=176?' · mayoría absoluta':row.after.yes>row.after.no?' · ganaría en segunda':' · aún faltan apoyos');
}

export function dailyCard(state,source,bundle,option,current,h){
  const {esc,fmt,district,party,staff,actionIcon,teamTaskSummary,shortAction,partyPortrait}=h;
  const {kind,plan,cost,preview,call}=option;
  const actor=plan.candidate;
  const rival=call?.target||(kind==='reply'&&actor.target);
  const title=headline(kind,option,h);
  const icon=rival?partyPortrait(rival):actionIcon(({tour:'visit',broadcast:'advertise'})[kind]||actor.id);
  const margin=d=>d?(d.kind==='attack'?'Ganar en ':'Defender en ')+d.provinceName+
    ' · '+fmt(d.votes)+(d.votes===1?' voto':' votos')+(d.kind==='attack'?' más':' de margen'):'';
  let lead='',detail='',trade='';
  if(kind==='pact'){
    lead=short(call.name)+' · '+vote[call.was]+' → '+vote[call.vote];
    detail=callLine(call);
    trade=`${call.count===1?'Una reunión podría':'Dos reuniones podrían'} cambiar su voto con el mismo acuerdo. Estimación del sondeo.`;
  }else if(kind==='tour'){
    lead=margin(option.primary);
    detail=margin(option.secondary);
    trade='Visitas '+option.primary.provinceName+' y anuncias tu campaña en '+option.secondary.provinceName+'. Márgenes del sondeo.';
  }else if(kind==='reply'){
    const result=replyCost(state,source,plan);
    lead='Puedes ganar alcance y quitárselo al '+short(party(actor.target).name)+'.';
    detail='Riesgo de que se vuelva en tu contra · '+result.risk+' %';
    trade=result.text;
  }else if(kind==='rest'){
    lead='Recuperas '+preview.rest.gain+' de energía con el descanso.';
    detail='Al cierre · '+(state.parties.P1.energy+preview.rest.totalGain)+' de energía';
    trade='Tu candidatura deja los focos a los rivales por un turno.';
  }else if(kind==='fundraise'){
    lead='Ingresas '+preview.fundraising.gain+' de caja al cierre.';
    detail='Te quedarían '+(state.parties.P1.budget-cost.budget+preview.fundraising.gain)+' de caja.';
    trade=preview.fundraising.abuse?'Otra recaudación te cuesta '+Math.abs(preview.fundraising.reputationDelta)+' de reputación.':'Renuncias a hacer campaña en persona este turno.';
  }else if(kind==='visit'){
    const d=duelPreview(state,source,actor.target);
    lead=margin(d)||'Visita a '+district(actor.target).name;
    detail=d?.rivalName?'Te lo disputas con el '+short(d.rivalName)+'.':'Concentras el esfuerzo en una provincia.';
    trade='Dejas al equipo libre y ahorras sus gastos.';
  }else{
    lead=kind==='broadcast'?'Entrevista y publicidad en todo tu ámbito.':'Difundes tu programa sin enfriar la relación con otros partidos.';
    detail=preview.yield.readinessConsumed?'Entrevista reforzada · usas 1 preparación':'Entrevista sin preparación';
    trade=preview.yield.repeatPercent<100?'Por repetición, la entrevista conserva el '+preview.yield.repeatPercent+' % de su efecto antes de cansancio y cohesión.':
      kind==='broadcast'?'La publicidad se paga aparte y ocupa a un miembro del equipo.':'El equipo queda disponible salvo que necesites ensayar.';
  }
  const picked=samePlan(plan,current);
  const future=tomorrow(state,source,plan);
  const assignment=Object.entries(plan.staff).map(([id,t])=>`<li>${esc(staff(id).name.split(' ')[0])} · ${esc(teamTaskSummary(t))}</li>`).join('');
  return `<article class="daily-card daily-${kind}">
    <div class="daily-head"><i>${icon}</i><h3>${esc(title)}</h3></div>
    <div class="daily-stakes"><strong>${esc(lead)}</strong><span>${esc(detail)}</span></div>
    <p>${esc(trade)}</p>
    <details class="daily-roles"><summary>${esc(shortAction(actor))} · ver tareas${call?' y acuerdo':''}</summary>
      <ul>${assignment}</ul>${call?`<small class="daily-programme">${esc(topicList(bundle.config,call.offer))}</small>`:''}
    </details>
    <span class="daily-total">Total · ${cost.budget} de caja · ${cost.energy} de energía</span>
    ${future?.warning?`<small class="daily-warning">${esc(future.warning)}</small>`:''}
    <button type="button" aria-label="${picked?'Ya preparado':'Preparar'} · ${esc(title)}" data-act="take-plan" data-plan="${kind}" ${picked?'disabled':''}>${picked?'Ya está preparado':'Preparar este plan →'}</button>
  </article>`;
}
