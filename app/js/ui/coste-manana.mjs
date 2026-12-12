import {actionCost,validatePlan} from '../core/actions.mjs';
import {resolveCampaignBundle} from '../core/campaign.mjs';
import {actionPreview} from './preview.mjs';
import {teamWork} from './team.mjs';

// State after the player's own plan and the automatic energy recovery. No
// assumption about tomorrow's headline, the opponents or the ballot.
export function tomorrow(state,source,plan){
  if(state?.phase!=='planning'||state.rulesVersion!=='0.8.5')return null;
  const bundle=resolveCampaignBundle(source,state),c=bundle.config;
  if(state.turn>=c.turns)return null;
  const check=validatePlan(state,plan,bundle);
  if(!check.ok)return null;
  const own=state.parties.P1;
  const view=actionPreview(state,bundle,plan.candidate,{plan});
  const budget=own.budget-check.cost.budget+(view.fundraising?.gain||0);
  const energy=Math.min(c.resources.energy.max,own.energy-check.cost.energy+
    (view.rest?.gain||0)+c.resources.energy.recovery);
  const can=id=>{
    const cost=actionCost(state,bundle,'P1','candidate',id);
    return cost.budget<=budget&&cost.energy<=energy;
  };
  const visit=can('visit'),media=can('interview');
  const next=state.turn+1===c.turns?'el último turno':'el próximo turno';
  const warning=visit||media?'':`Con ${budget} de caja y ${energy} de energía, te faltarían recursos para Visitar o Medios en ${next}, salvo que cambie la situación.`;
  return {budget,energy,visit,media,warning};
}

export function replyCost(state,source,plan){
  if(plan?.candidate?.id!=='contrast')return null;
  const bundle=resolveCampaignBundle(source,state),c=bundle.config;
  const rule=c.candidateActions.find(a=>a.id==='contrast').effect;
  const prep=teamWork(state,bundle,{plan,rivalId:plan.candidate.target});
  const relation=prep.dialogue.proposed;
  const drop=Math.min(relation-c.resources.relation.min,Math.abs(rule.relation));
  const reputation=Math.min(state.parties.P1.reputation-c.resources.reputation.min,Math.abs(rule.boomerangReputation));
  const risk=prep.preparation.proposed?rule.riskPreparedPercent:rule.riskUnpreparedPercent;
  const text=(drop?`La relación cae ${drop} ${drop===1?'punto':'puntos'}.`:'La relación ya está al mínimo.')+
    ' Si sale mal, pierdes alcance'+(reputation?' y '+reputation+' de reputación.':'.');
  return {risk,drop,reputation,text};
}

// The public result of this specific exchange lives in the accepted plan.
// Never infer that a rival lost votes from a change in the national poll.
export function replyOutcome(candidate){
  if(candidate?.actionId!=='contrast')return '';
  const own=candidate.changes.find(c=>c.stat==='support'&&c.partyId==='P1');
  const other=candidate.changes.find(c=>c.stat==='support'&&c.partyId===candidate.target);
  if(own?.requested<0)return own.delta<0?'La réplica se vuelve contra ti. Pierdes alcance.':'La réplica se vuelve contra ti.';
  if(other?.delta<0)return own?.delta>0?'La réplica funciona. Ganas alcance y tu rival lo pierde.':'Tu rival pierde alcance en las provincias que compartís.';
  if(own?.delta>0&&other)return 'Ganas alcance. Tu rival resiste.';
  return other?'La réplica no cambia el alcance de ninguno.':'';
}
