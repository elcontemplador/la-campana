import {validatePlan} from '../core/actions.mjs';
import {resolveCampaignBundle,campaignDefinition} from '../core/campaign.mjs';
import {territorialPlay} from './pulso-territorial.mjs';
import {rivalStory} from './rival-story.mjs';
import {callOptions} from './llamadas.mjs';
import {waitingTeam,openingPlan,nextDistrict} from './ritmo.mjs';
import {actionPreview} from './preview.mjs';

export function replyTo(state,source){
  if(state?.phase!=='planning')return null;
  const bundle=resolveCampaignBundle(source,state);
  return bundle.config.parties.filter(p=>p.id!=='P1').map(p=>rivalStory(state,source,{partyId:p.id}))
    .find(s=>s?.turn===state.turn-1&&s.actionId==='contrast'&&s.target==='P1')||null;
}

export function samePlan(a,b){
  const equal=(x,y)=>x?.id===y?.id&&(x?.id==='interview'||(x?.target??null)===(y?.target??null));
  return !!a&&!!b&&equal(a.candidate,b.candidate)&&Object.keys(a.staff).length===Object.keys(b.staff).length
    &&Object.entries(a.staff).every(([id,t])=>equal(t,b.staff[id]));
}

// Two alternatives for today, independent of the current draft. They must be
// complete, legal, genuinely different, and immediately reversible in the UI.
export function dailyPlans(state,source,{reserveBudget=null}={}){
  if(state?.phase!=='planning'||state.rulesVersion!=='0.8.5'||state.turn<2||
    state.publishedPolls?.P1?.turn!==state.turn-1)return [];
  const bundle=resolveCampaignBundle(source,state),{config:c}=bundle,own=state.parties.P1;
  const remaining=c.turns-state.turn,provinceId=nextDistrict(state,source);
  const reserve=reserveBudget??(remaining<=2?c.negotiation.counterofferBudgetCost:0);
  const {plan:base}=openingPlan(state,source,{provinceId,reserveBudget});
  const staff=waitingTeam(state),ids=Object.keys(staff);
  const propose=(kind,plan,extra={})=>{
    const check=validatePlan(state,plan,bundle);
    if(!check.ok||(check.cost.budget+reserve>own.budget&&check.cost.budget>0))return null;
    return {kind,plan,cost:check.cost,preview:actionPreview(state,bundle,plan.candidate,{plan}),...extra};
  };
  const practice={id:'prepare',target:null},visit={id:'visit',target:provinceId};
  const media={id:'interview',target:'national'};
  const speaker=ids.find(id=>c.staff.find(s=>s.id===id)?.bonus.extraReadiness)||ids[0];
  const advice=base.candidate,resting=['fundraise','rest'].includes(advice.id);
  const withMedia=(kind,candidate,advert=false)=>{
    const roles={...staff},free=[...ids];
    if(!own.readiness&&speaker){
      roles[speaker]=practice;
      free.splice(free.indexOf(speaker),1);
    }
    if(advert){
      if(!free.length)return null;
      roles[free[0]]={id:'advertise',target:'national'};
    }
    return propose(kind,{candidate,staff:roles});
  };
  const reply=replyTo(state,bundle);
  const response=reply?withMedia('reply',{id:'contrast',target:reply.partyId}):null;
  const interview=withMedia('media',media)||propose('media',{candidate:media,staff});
  const choices=[];
  const add=option=>{
    if(option&&choices.length<2&&!choices.some(item=>samePlan(item.plan,option.plan)))choices.push(option);
  };
  const solo=propose('visit',{candidate:visit,staff});
  // Buying time matters when cash or energy is low. Make the cost of one
  // more appearance visible even when a rest or fundraiser is proposed.
  if(resting&&remaining)add(propose(advice.id,base));
  if(response){add(response);if(!resting)add(interview);}
  if(!resting&&choices.length<2&&ids.length&&campaignDefinition(bundle,state).objective.kind==='government'){
    for(const call of callOptions(state,bundle,{maxCalls:ids.length})){
      if(!call.improvesBest)continue;
      const roles={...staff};
      const order=[...ids].sort((a,b)=>Number(a===speaker)-Number(b===speaker));
      for(const id of order.slice(0,call.count))roles[id]={id:'mediate',target:call.target};
      const other=order[call.count];
      // The hypothetical comparison changes only the relationship in question.
      // No contrast or unrelated meeting can silently change the same table.
      const candidate=own.readiness&&advice.id==='visit'?media:advice;
      const rehearsal=other&&own.readiness<3&&
        (state.turn<bundle.content.events.find(e=>e.id==='E07')?.turn||candidate.id==='interview'&&!own.readiness);
      const option=(rehearsal&&propose('pact',{candidate,staff:{...roles,[other]:practice}},{call}))||
        propose('pact',{candidate,staff:roles},{call})||
        propose('pact',{candidate:media,staff:roles},{call});
      if(!option)continue;
      add(option);break;
    }
  }
  if(choices.length<2&&!resting){
    const pair=territorialPlay(state,bundle,{reserveBudget});
    if(pair){
      const tasks={...pair.plan.staff};
      // A call is a real opportunity cost. Do not book the pact in both plans.
      if(choices.some(p=>p.kind==='pact'))for(const id of ids)
        if(tasks[id].id==='mediate')tasks[id]=staff[id];
      add(propose('tour',{candidate:pair.plan.candidate,staff:tasks},
        {primary:pair.primary,secondary:pair.secondary,actor:pair.actor}));
    }
  }
  if(!resting&&choices.length<2&&!choices.some(p=>p.kind==='pact')){
    add(withMedia('broadcast',media,true));
  }
  if(choices.length<2){
    if(choices.some(p=>p.kind==='broadcast'))add(solo);
    const hasMedia=choices.some(p=>p.plan.candidate.id==='interview');
    if(hasMedia)add(solo);
    else add(interview);
    add(solo);
  }
  // Resource-starved campaigns may have only one viable agenda.
  return choices.length===2?choices:[];
}
