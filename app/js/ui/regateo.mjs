import {allOffers,getNegotiationPreview} from '../core/negotiation.mjs';
import {resolveCampaignBundle} from '../core/campaign.mjs';

const difference=(a,b)=>a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0)/2;
const balance=r=>r.totals.yes-r.totals.no;
const rank=r=>r.totals.yes>=176?2:balance(r)>0?1:0;
const label={yes:'sí',abstain:'abstención',no:'no'};

// Every move preserves all six points. Recalculate votes for the whole
// chamber, including partners who could withdraw when another one joins.
export function bargaining(state,source,offer){
  if(state?.phase!=='negotiation'||state.rulesVersion!=='0.8.5'||
    state.negotiation?.proponent!=='P1'||state.negotiation.stage!=='offer'||!Array.isArray(offer))return null;
  const bundle=resolveCampaignBundle(source,state),{topics,negotiation:n,parties}=bundle.config;
  const current=getNegotiationPreview(state,source,offer,'yes');
  if(!current)return null;
  const losses=o=>topics.filter((t,i)=>state.commitments.includes(t.id)&&o[i]<n.commitmentMinUnits);
  const partiesHere=parties.filter(p=>p.id!=='P1'&&state.electionResult.national.seatsByParty[p.id]);
  const rows=allOffers(bundle.config).map(o=>{
    const preview=getNegotiationPreview(state,source,o,'yes');
    const changes=partiesHere.filter(p=>current.votes[p.id]!==preview.votes[p.id])
      .map(p=>({id:p.id,name:p.name,from:current.votes[p.id],to:preview.votes[p.id]}));
    return {offer:o,preview,changes,lost:losses(o),steps:difference(offer,o)};
  });
  const held=losses(offer);
  const goals=rows.filter(r=>rank(r.preview)>rank(current)||
    rank(r.preview)===rank(current)&&(r.lost.length<held.length||
      rank(current)===0&&balance(r.preview)>balance(current)))
    .sort((a,b)=>Number(!!rank(b.preview))-Number(!!rank(a.preview))||a.lost.length-b.lost.length||rank(b.preview)-rank(a.preview)||
      a.steps-b.steps||balance(b.preview)-balance(a.preview));
  const best=goals[0];
  const moves=rows.filter(r=>r.steps===1).map(r=>{
    const from=topics.findIndex((t,i)=>r.offer[i]<offer[i]);
    const to=topics.findIndex((t,i)=>r.offer[i]>offer[i]);
    const towards=best&&goals.some(goal=>rank(goal.preview)===rank(best.preview)&&goal.steps===best.steps&&
      goal.lost.length===best.lost.length&&difference(r.offer,goal.offer)===best.steps-1);
    return {...r,from,to,towards:!!towards};
  }).sort((a,b)=>Number(b.towards)-Number(a.towards)||a.lost.length-b.lost.length||
    balance(b.preview)-balance(a.preview)||a.from-b.from||a.to-b.to);
  const protectedWin=rows.some(r=>!r.lost.length&&rank(r.preview)>0);
  const win=rows.some(r=>rank(r.preview)>0);
  const cost=Math.min(held.length*n.brokenCommitmentReputationCost,state.parties.P1.reputation-bundle.config.resources.reputation.min);
  const majority=rank(current)===2?'Mayoría en primera':rank(current)===1?'Mayoría en segunda':'Faltan apoyos';
  return {current,held,cost,moves,win,protectedWin,majority,steps:best?.steps||0};
}

export function bargainView(table,bundle,history,{esc,fmt}){
  const {topics}=bundle.config;
  const {current,held,cost,majority,win,protectedWin,moves,steps}=table;
  const {yes,no,abstain}=current.totals;
  const hint=!win?'Ningún reparto de los seis puntos te da la mayoría con estos apoyos.':
    rank(current)?(held.length?'Puedes probar otro reparto antes de presentarlo.':''):
    (protectedWin?'Hay una mayoría que mantiene tus dos prioridades.':'Para gobernar tendrías que recortar alguna de tus dos prioridades.')+
    (steps>1?' Busca una combinación en '+steps+' movimientos.':'');
  const changes=m=>m.changes.map(p=>p.name.replace(/^Partido /,'')+' · '+label[p.from]+' → '+label[p.to]).join('. ');
  const buttons=group=>group.map(m=>`<button type="button" class="${m.towards?'towards':''}" data-act="bargain-move" data-exchange="${m.from}-${m.to}">
      <strong>${esc(topics[m.from].name)} → ${esc(topics[m.to].name)}</strong>
      <span>${esc(changes(m)||'Los votos se mantienen')}</span>
      <small>${m.preview.totals.yes} síes · ${m.preview.totals.no} noes${m.lost.some(t=>!held.includes(t))?' · recortas una prioridad':''}</small>
    </button>`).join('');
  const reduction=held.length?'Recortas '+held.map(t=>t.name.toLowerCase()).join(' y ')+'. Si gobiernas, pierdes '+cost+' de reputación.':'Mantienes tus dos prioridades.';
  return `<section class="bargain">
    <div class="bargain-score" role="status" aria-live="polite" tabindex="-1">
      <strong>${majority}</strong><span>${fmt(yes)} síes · ${fmt(no)} noes · ${fmt(abstain)} abstenciones</span>
      <p>${esc(reduction)}</p>
    </div>
    <div class="bargain-units">${topics.map((t,i)=>`<div><span>${esc(t.name)}</span><b>${current.offer[i]}</b><span class="bargain-track" aria-hidden="true">${[1,2,3].map(n=>`<i class="${current.offer[i]>=n?'chosen':''}"></i>`).join('')}</span></div>`).join('')}</div>
    <p>${esc(hint)} Mueve un punto y mira quién cambia de voto. Conservas una prioridad con al menos ${bundle.config.negotiation.commitmentMinUnits} puntos.</p>
    <div class="bargain-moves">${buttons(moves.slice(0,4))}</div>
    ${moves.length>4?`<details class="other-trades"><summary>Ver los demás movimientos (${moves.length-4})</summary><div class="bargain-moves">${buttons(moves.slice(4))}</div></details>`:''}
    <div class="bargain-actions"><button type="button" data-act="bargain-back" ${history?'':'disabled'}>Deshacer</button>
    <button type="button" class="primary" data-act="bargain-use">Usar este borrador →</button></div>
    <small>Cerrar descarta el ensayo. Solo «Presentar esta propuesta» lleva tu acuerdo a votación.</small>
  </section>`;
}
