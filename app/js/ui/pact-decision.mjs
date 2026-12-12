import {getNegotiationPreview,secondBallotOptions} from '../core/negotiation.mjs';
import {knownPartners} from './llamadas.mjs';
import {pactRoutes} from './propuestas.mjs';
import {pactStory} from './pacts.mjs';
import {ballotChoices,ballotForecast} from './ballot-choices.mjs';

// One political choice, its renunciation and its confirmation before the details.
export function pactDecision({state,sourceBundle,bundle,ui,h}){
  const {esc,fmt,party,partyBadge,phaseHeading,programmeView,pactPartyView,previewBody,voteHemicycleView,counterofferView,proposalOrderView,dialogueBridgeView,partyPortrait}=h;
  const n=state.negotiation,own=n.proponent==='P1',editing=own&&n.stage==='offer';
  const pendingVote=!own&&!ui.vote;
  const suggested=editing?pactRoutes(state,sourceBundle):[];
  const seen=new Set();
  const choices=suggested.filter(item=>{const votes=getNegotiationPreview(state,sourceBundle,item.offer,'yes').votes;const signature=[...bundle.config.parties.map(p=>p.id+':'+votes[p.id]),...bundle.config.topics.map((t,i)=>state.commitments.includes(t.id)&&item.offer[i]<bundle.config.negotiation.commitmentMinUnits?t.id:'')].join(':');if(seen.has(signature))return false;seen.add(signature);return true;});
  if(!ui.offer)ui.offer=n.offer?[...n.offer]:choices[0]?[...choices[0].offer]:[2,2,1,1];
  const offer=editing?ui.offer:n.offer,preview=getNegotiationPreview(state,sourceBundle,offer,own?'yes':(ui.vote||'abstain'));
  const story=pactStory(state,sourceBundle,{offer,playerVote:own?'yes':(ui.vote||'abstain')});
  const total=offer.reduce((a,b)=>a+b,0),valid=total===bundle.config.negotiation.topicsUnits;
  const labels={yes:'Sí',no:'No',abstain:'Abstención'};
  const ballots=own?null:ballotChoices(state,sourceBundle);
  const names=ids=>ids.map(id=>party(id)?.name||id).join(', ');
  const reductions=values=>bundle.config.topics.filter((t,i)=>state.commitments.includes(t.id)&&values[i]<bundle.config.negotiation.commitmentMinUnits);
  const concession=values=>{const cut=reductions(values);return cut.length?'Reduces '+cut.map(t=>t.name.toLowerCase()).join(' y '):'Mantienes tus dos prioridades';};
  const route=view=>{
    const support=Object.keys(view.votes).filter(id=>id!==n.proponent&&view.votes[id]==='yes'&&state.electionResult.national.seatsByParty[id]);
    const abstain=Object.keys(view.votes).filter(id=>id!==n.proponent&&view.votes[id]==='abstain'&&state.electionResult.national.seatsByParty[id]);
    return `${support.length?'Apoyan: '+names(support)+'. ':`${party(n.proponent).name} sostiene los síes. `}${abstain.length?'Se abstienen: '+names(abstain)+'.':''}`;
  };
  const status=view=>n.ballot===2?(view.totals.yes>view.totals.no?'Puede ganar esta votación':'Todavía faltan apoyos'):view.totals.yes>=176?'Puede ganar en primera':view.totals.yes>view.totals.no?'Puede ganar en segunda':'Todavía faltan apoyos';
  const previewLine=view=>`${fmt(view.totals.yes)} síes · ${fmt(view.totals.no)} noes · ${fmt(view.totals.abstain)} abstenciones`;
  const gap=view=>{
    if(!view||!own)return '';
    const {yes,no}=view.totals,missing=176-yes;
    const count=n=>n===1?'1 sí':n+' síes';
    if(n.ballot===2)return status(view)+'. '+(yes>no?
      `Los síes superan a los noes por ${yes-no} ${yes-no===1?'voto':'votos'}.`:
      yes===no?'El empate deja fuera tu propuesta.':`Los noes superan a los síes por ${no-yes} ${no-yes===1?'voto':'votos'}.`);
    if(yes>=176)return 'Alcanzas la mayoría absoluta con '+yes+' síes.';
    const first=n.ballot===1?`Para la primera te falta${missing===1?'':'n'} ${count(missing)}. `:'';
    if(yes>no)return first+`En segunda saldrías elegido por ${yes-no} ${yes-no===1?'voto':'votos'} de diferencia.`;
    const diff=Math.floor((no-yes)/2)+1;
    return first+`En segunda necesitarías que al menos ${diff} ${diff===1?'voto pasara':'votos pasaran'} del no al sí, sin más cambios.`;
  };
  const previous=n.ballot===2?n.history.findLast(v=>v.proponent===n.proponent&&v.ballot===1):null;
  const selectedId=ui.offer.join('-');
  const partners=knownPartners(state,preview);
  const contacts=partners.length?`<details class="play-details campaign-partners"><summary>¿Qué votarían los partidos con los que hablaste?</summary>${partners.map(p=>`<p>${esc(party(p.id)?.name)} · ${p.count} ${p.count===1?'reunión':'reuniones'} · última en el turno ${p.turn} <b>${labels[p.vote]}</b></p>`).join('')}</details>`:'';
  const original=choices[0]?.offer;
  const emphasis=item=>item.label==='Tu programa original'||item.label==='Mantener tus prioridades'
    ?bundle.config.topics.filter(t=>state.commitments.includes(t.id)).map(t=>t.name+' '+item.offer[bundle.config.topics.indexOf(t)]).join(' · ')
    :state.rulesVersion==='0.8.5'&&original?bundle.config.topics.map((t,i)=>
      item.offer[i]===original[i]?'':t.name+' '+original[i]+' → '+item.offer[i]).filter(Boolean).join(' · ')
    :concession(item.offer);
  const partnersMoved=item=>!original||item.id===choices[0].id||!item.view?null:bundle.config.parties
    .filter(p=>state.electionResult.national.seatsByParty[p.id]&&choices[0].view.votes[p.id]!==item.view.votes[p.id])
    .map(p=>p.name.replace(/^Partido /,'')+' · '+labels[choices[0].view.votes[p.id]]+' → '+labels[item.view.votes[p.id]]).join('. ');
  const options=choices.map(item=>{const view=getNegotiationPreview(state,sourceBundle,item.offer,'yes');const same=choices.some(other=>other.id!==item.id&&other.yes===item.yes&&other.no===item.no&&other.abstain===item.abstain);return `<button type="button" class="pact-route" data-offer-choice="${item.id}" aria-pressed="${selectedId===item.id}"><strong>${esc(same&&item.label==='Buscar más apoyos'?'Otro reparto del programa':item.label)}</strong><span>${esc(emphasis(item))}</span>${state.rulesVersion==='0.8.5'&&item.concessions?.length?`<small class="pact-loss">${esc(concession(item.offer))} · −${Math.min(item.concessions.length*bundle.config.negotiation.brokenCommitmentReputationCost,state.parties.P1.reputation-bundle.config.resources.reputation.min)} de reputación si gobiernas</small>`:''}<small>${esc(partnersMoved(item)||route(view))}</small><b>${esc(status(view))} · ${fmt(view.totals.yes)} síes · ${fmt(view.totals.no)} noes${same?' · mismo total de votos, otro reparto':''}</b></button>`;}).join('');
  const canTry=editing&&state.rulesVersion==='0.8.5'&&valid;
  const deadEnd=canTry&&choices.every(row=>row.level===0);
  const nextCandidate=n.proponents?.[n.index+1];
  const nextDesk=deadEnd?`<p class="pact-next">Ningún reparto te da la mayoría con estos apoyos. ${nextCandidate?'Si pierdes ambas votaciones, decidirás si apoyas al '+esc(party(nextCandidate).name)+'.':'Si fallan ambas votaciones, se bloquea la investidura.'}</p>`:'';
  const workshop=canTry?`<button type="button" class="bargain-open" data-act="bargain" aria-haspopup="dialog">Negociar punto a punto <span>Probar otro reparto →</span></button>`:'';
  const voteMeaning=ballots&&state.rulesVersion==='0.8.5'&&ballots.options.some(row=>row.forecast.passes)&&
    ballots.options.some(row=>!row.forecast.passes)?`<p class="pact-next">Tu voto puede decidir esta votación. ${ballots.options.find(row=>row.vote==='abstain')?.forecast.passes?'Bastaría tu abstención para que el acuerdo salga adelante.':'Mira qué pasa si votas sí o te abstienes.'}</p>`:'';
  let revision='';
  if(own&&n.ballot===2&&['0.7.0','0.8.0','0.8.1','0.8.2', '0.8.3','0.8.4','0.8.5'].includes(bundle.config.rulesVersion)){
    const changes=secondBallotOptions(state,sourceBundle);
    const useful=changes.filter(c=>c.after.totals.yes-c.after.totals.no>c.before.totals.yes-c.before.totals.no||reductions(c.offer).length<reductions(n.offer).length);
    const rescue=state.rulesVersion==='0.8.5'&&useful.find(c=>c.before.totals.yes<=c.before.totals.no&&c.after.totals.yes>c.after.totals.no);
    const votesMoved=c=>bundle.config.parties.filter(p=>state.electionResult.national.seatsByParty[p.id]>0&&c.before.votes[p.id]!==c.after.votes[p.id])
      .map(p=>p.name+' · '+labels[c.before.votes[p.id]]+' → '+labels[c.after.votes[p.id]]).join('. ');
    revision=n.revisionUsed?'<p class="note">Ya has revisado el acuerdo. La siguiente decisión es votar.</p>':`<details class="last-negotiation" data-ui-fold="last-negotiation" ${(ui.folds?.['last-negotiation']??!!rescue)?'open':''}><summary>Las últimas 48 horas · ${rescue?'un cambio te da la mayoría':'revisar una prioridad'}</summary><p>Compara el acuerdo actual → tras revisar. Puedes mover una unidad una sola vez por ${fmt(bundle.config.negotiation.secondBallotRevisionCost)} de caja, o votar directamente. Elegir una tarjeta todavía no cambia el acuerdo.</p>${useful.slice(0,3).map(c=>{const from=n.offer.findIndex((v,i)=>c.offer[i]<v),to=n.offer.findIndex((v,i)=>c.offer[i]>v);return `<button type="button" class="pact-route" data-revision-choice="${c.offer.join('-')}" aria-pressed="${ui.revisionOffer?.join('-')===c.offer.join('-')}"><strong>${esc(bundle.config.topics[from].name)} → ${esc(bundle.config.topics[to].name)}</strong>${state.rulesVersion==='0.8.5'&&votesMoved(c)?`<span class="revised-parties">${esc(votesMoved(c))}</span>`:''}<span>${esc(concession(c.offer))}</span><small class="revision-votes">Síes ${fmt(c.before.totals.yes)} → ${fmt(c.after.totals.yes)} · Noes ${fmt(c.before.totals.no)} → ${fmt(c.after.totals.no)}</small><small>Abstenciones ${fmt(c.before.totals.abstain)} → ${fmt(c.after.totals.abstain)} · ${fmt(c.cost)} de caja</small><b class="revision-forecast">${esc(ballotForecast(c.after)?.text||'')}</b></button>`;}).join('')||'<p>No hay una revisión asequible que mejore el margen de voto o recupere una prioridad.</p>'}${ui.revisionOffer&&useful.slice(0,3).some(c=>c.offer.join('-')===ui.revisionOffer.join('-'))?`<p>${esc(concession(ui.revisionOffer))}. Si te invisten, cada prioridad reducida cuesta ${bundle.config.negotiation.brokenCommitmentReputationCost} de reputación.</p><button type="button" class="primary" data-act="confirm-revision">Revisar por ${fmt(bundle.config.negotiation.secondBallotRevisionCost)} de caja →</button>`:''}</details>`;
    if(!n.revisionUsed&&!useful.length)revision='<p class="revision-empty">No hay una revisión asequible que mejore el margen de voto o recupere una prioridad.</p>';
  }
  const voteButtons=ballots?`<fieldset class="vote-choice-field"><legend>Tu voto · decides tus ${fmt(ballots.playerSeats)} escaños</legend><div class="vote-actions vote-comparison">${ballots.options.map(item=>`<button type="button" data-vote="${item.vote}" aria-pressed="${ui.vote===item.vote}"><strong>${labels[item.vote]}</strong><span class="vote-choice-counts">${fmt(item.totals.yes)} síes · ${fmt(item.totals.no)} noes</span><small>${fmt(item.totals.abstain)} abstenciones</small><span class="vote-choice-rule">${esc(item.forecast.text)}</span>${item.bridgePartners.length?`<small class="vote-choice-bridge">Tu diálogo cambia también el voto de ${esc(item.bridgePartners.map(p=>p.name).join(' y '))}.</small>`:''}</button>`).join('')}</div>${ballots.playerSeats===0?'<p>Sin escaños: tu voto no suma al resultado.</p>':''}</fieldset>`:'';
  const submit=editing?`<button type="button" class="primary launch-play" data-act="propose" data-tutorial-target="pact" ${valid?'':'disabled'}>Presentar esta propuesta →</button>`:`${own?'<p>Tu candidatura vota a favor.</p>':`${voteMeaning}${voteButtons}${pendingVote?'<p class="vote-confirm-hint" id="pick-ballot">Elige Sí, No o Abstención para poder votar.</p>':`<p class="vote-selected-route">${esc(route(preview))}</p><p class="vote-selected-rule">${esc(ballotForecast(preview)?.detail||'')}</p><p class="vote-confirm-hint">Puedes cambiar de voto antes de confirmarlo.</p>`}`}<button type="button" class="primary launch-play" data-act="vote" data-tutorial-target="pact" ${pendingVote?'disabled aria-describedby="pick-ballot"':''}>${own||pendingVote?'Celebrar':'Confirmar «'+labels[ui.vote]+'» en'} ${n.ballot===2?'segunda':'primera'} votación →</button>`;
  return `${phaseHeading(`Investidura · propuesta ${n.index+1} / ${bundle.config.negotiation.rounds}`,editing?'Elige qué acuerdo quieres defender.':own?'Tu propuesta busca una mayoría.':`${party(n.proponent).name} pide tu apoyo.`,n.ballot===2?'Segunda votación: más síes que noes.':'Primera votación: 176 síes.',partyBadge(n.proponent))}${previous?`<p class="ballot-context">Primera votación: ${esc(previewLine(previous))}. No alcanzó 176.</p>`:''}<div class="negotiation-grid pact-play pact-decision"><section class="paper-card">${editing?`<div class="pact-route-list" role="group" aria-label="Propuestas sugeridas">${options}</div>${workshop}${nextDesk}`:''}${revision}<div class="pact-confirmation"><h2>${editing?'Esta es tu elección':'El acuerdo sobre la mesa'}</h2><p class="pact-renunciation">${esc(pendingVote?concession(offer):story?.tradeoff.text||concession(offer))}</p>${preview&&own?`<strong>${esc(previewLine(preview))}</strong><p>${esc(route(preview))}</p>${deadEnd?'':`<p class="pact-forecast">${esc(gap(preview))}</p>`}`:''}${!valid?'<p class="note warning">Completa las seis unidades del programa.</p>':''}${submit}</div><details class="play-details programme-adjust" data-ui-fold="programme" ${ui.folds?.programme?'open':''}><summary>${editing?'Ajustar el reparto del programa':'Ver el programa completo'}</summary>${programmeView(offer,editing)}${editing?`<p>${total} / ${bundle.config.negotiation.topicsUnits} unidades</p>`:''}</details>${editing?'':counterofferView()}${ballots?.options.some(o=>o.bridgePartners.length)?`<details class="play-details"><summary>Por qué tu voto abre el diálogo</summary>${dialogueBridgeView(n.proponent,offer)}</details>`:dialogueBridgeView(n.proponent,offer)}</section><section class="paper-card pact-support"><h2>Así quedaría la votación</h2>${pendingVote?'<p>Las tres opciones muestran cuántos síes y noes habría con tu voto.</p>':''}${!pendingVote&&preview?`<div class="pact-ally-faces" aria-label="Partidos que apoyarían o se abstendrían">${story.parties.filter(p=>p.seats>0&&p.vote!=='no').map(p=>`<span><i>${partyPortrait?partyPortrait(p.partyId):''}</i><strong>${esc(p.name)}</strong><small>${labels[p.vote]}</small></span>`).join('')}</div>${voteHemicycleView(preview)}`:''}${contacts}<details ${pendingVote?'hidden':''} class="play-details" data-ui-fold="pact-parties" ${ui.folds?.['pact-parties']?'open':''}><summary>Quién apoya, quién se abstiene y por qué</summary><div class="pact-supporters">${story?.parties.map(pactPartyView).join('')||''}</div>${preview?previewBody(preview):''}</details><details class="play-details"><summary>Orden de las propuestas</summary>${proposalOrderView()}</details>${n.history.length?`<details class="play-details"><summary>Votaciones anteriores</summary>${n.history.map(v=>`<p>${esc(party(v.proponent).name)} · ${v.ballot}.ª votación: ${esc(previewLine(v))}</p>`).join('')}</details>`:''}</section></div>`;
}
