import {resolveCampaignBundle} from '../core/campaign.mjs';
import {validatePlan} from '../core/actions.mjs';
import {teamWork} from './team.mjs';
import {pollChamber} from './mayorias.mjs';
import {meetingAgenda} from './meeting-agenda.mjs';

// A shortcut to an existing staff task. Never change the other assignment,
// the candidate action, the news reservation or the live game here.
export function meetingOptions(state,source,plan,staffId){
  if(state?.phase!=='planning'||!plan?.staff?.[staffId]||!state.selectedStaff.includes(staffId)
      ||state.reservedStaff.includes(staffId))return [];
  const bundle=resolveCampaignBundle(source,state);
  const seats=pollChamber(state,source);
  const without={...plan,staff:{...plan.staff,[staffId]:{id:'wait',target:null}}};
  return bundle.config.parties.filter(p=>p.id!=='P1').map(partner=>{
    const target=partner.id;
    const draft={candidate:{...plan.candidate},staff:{...plan.staff,[staffId]:{id:'mediate',target}}};
    const check=validatePlan(state,draft,source);
    // Measure the extra benefit over the other confirmed tasks. Two meetings
    // may reach the cap even if the first person in execution order gets credit.
    let effect=null;
    if(check.ok){
      const before=teamWork(state,source,{plan:without,rivalId:target}).dialogue.proposed;
      const after=teamWork(state,source,{plan:draft,rivalId:target}).dialogue.proposed;
      effect={before,after,gain:after-before};
    }
    const other=seats?.[target],total=seats?seats.P1+other:null;
    const agenda=meetingAgenda(state,source,target);
    const common=bundle.config.topics.filter(t=>state.parties.P1.positions[t.id]===partner.positions[t.id]);
    return {target,name:partner.name,draft,check,agenda,total,other,
      common:common.map(t=>t.name),effect};
  }).sort((a,b)=>b.common.length-a.common.length||b.total-a.total);
}
