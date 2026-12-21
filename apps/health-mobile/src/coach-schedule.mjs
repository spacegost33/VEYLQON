import {coachPlan} from './backyard-coach.js';
export const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
export const goals=['5K','10K','Half Marathon','Marathon','Backyard Ultra','Endurance','General fitness'];
export const experiences=['Beginner','Intermediate','Advanced'];
export const dayNumber=d=>Date.parse(d+'T00:00:00Z')/86400000;
export const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(dayNumber(d))&&new Date(dayNumber(d)*86400000).toISOString().slice(0,10)===d;
export const addDays=(d,n)=>new Date((dayNumber(d)+n)*86400000).toISOString().slice(0,10);
export const monday=d=>addDays(d,-((new Date(d+'T00:00:00Z').getUTCDay()+6)%7));
export function buildSchedule(input,today){
 if(!goals.includes(input.goal))throw Error('Choose a training goal');
 const base=coachPlan(input);
 const startDate=input.startDate??today,targetDate=input.targetDate??addDays(startDate,55);
 if(!validDate(startDate)||!validDate(targetDate)||!validDate(today)||Math.abs(dayNumber(startDate)-dayNumber(today))>2)throw Error('Choose a valid start and target date');
 const span=dayNumber(targetDate)-dayNumber(startDate);
 if(span<6||span>363)throw Error('Target date must be 1–52 weeks from the start');
 const experience=input.experience??'Intermediate';
 if(!experiences.includes(experience))throw Error('Choose your training experience');
 const selected=input.weekdays??[0,1,2,4,5,3].slice(0,base.days);
 if(!Array.isArray(selected)||selected.length!==base.days||new Set(selected).size!==selected.length||selected.some(d=>!Number.isInteger(d)||d<0||d>6))throw Error('Choose 2–6 distinct training days');
 const sorted=[...selected].sort((a,b)=>a-b);
 const active=base.lowRecovery?sorted.slice(0,3):sorted;
 // Fixed conservative template; does not infer fitness or prescribe automatic load increases.
 const minutes=Math.min(base.minutes,experience==='Beginner'?30:experience==='Intermediate'?60:90);
 const schedule=weekdays.map((_,i)=>{
  const j=active.indexOf(i);
  if(j<0)return {weekday:i,title:'Rest and recovery',minutes:0,sport:'Recovery'};
  if(base.lowRecovery)return {weekday:i,title:'Gentle walk or mobility',minutes:Math.min(minutes,20),sport:'Walk'};
  if(base.goal==='General fitness')return {weekday:i,title:j%2?'Strength and mobility':'Easy aerobic walk',minutes,sport:j%2?'Strength':'Walk'};
  return {weekday:i,title:j===active.length-1?'Easy endurance run / walk':'Easy conversational run',minutes,sport:'Run'};
 });
 return {...base,schedule,startDate,targetDate,experience,weekdays:sorted,weeks:Math.ceil((dayNumber(targetDate)-dayNumber(monday(startDate))+1)/7)};
}
// Legacy records have no metadata. Keep their original schedule, not invented historical progress.
export function planDates(plan,today){
 if(!plan)return null;
 const start=plan.startDate||today,end=plan.targetDate||addDays(monday(start),6);
 return {start,end,anchor:monday(start),weeks:Math.ceil((dayNumber(end)-dayNumber(monday(start))+1)/7)};
}
export function weekOf(plan,today){const d=planDates(plan,today);return d?Math.max(0,Math.min(d.weeks-1,Math.floor((dayNumber(today)-dayNumber(d.anchor))/7))):0}
export function sessionsForWeek(plan,today,index){
 const d=planDates(plan,today);if(!d||index<0||index>=d.weeks)return [];
 return weekdays.map((label,i)=>{
  const date=addDays(d.anchor,index*7+i),s=plan.schedule.find(x=>x.weekday===i)||{title:'Rest',minutes:0};
  return {...s,label,date,outside:date<d.start||date>d.end};
 });
}
export function activityMatches(s,a){
 if(!s.minutes||s.outside||a.date!==s.date||Number(a.minutes)<=0)return false;
 const sport=s.sport||(/strength|mobility/i.test(s.title)?'Strength':/walk/i.test(s.title)&&!/run/i.test(s.title)?'Walk':'Run');
 const pattern={Run:/run|jog/,Walk:/walk|hik/,Strength:/strength|workout|gym/,Cycle:/cycl|ride|bike/,Swim:/swim/}[sport];
 return !!pattern?.test(String(a.type||'').toLowerCase());
}
export function planProgress(plan,today,activities){
 const d=planDates(plan,today);if(!d)return {done:0,total:0,percent:0,weekDone:0,weekTotal:0};
 let done=0,total=0,weekDone=0,weekTotal=0;
 const week=weekOf(plan,today);
 for(let i=0;i<d.weeks;i++)for(const s of sessionsForWeek(plan,today,i)){if(!s.minutes||s.outside)continue;const recorded=s.date<=today&&activities.some(a=>activityMatches(s,a));total++;if(recorded)done++;if(i===week){weekTotal++;if(recorded)weekDone++}}
 return {done,total,percent:total?Math.round(done*100/total):0,weekDone,weekTotal};
}
export function adjustmentFor(plan){
 if(!plan||plan.low_recovery||plan.lowRecovery)return null;
 return {goal:plan.goal,days:plan.days,minutes:Math.max(10,Math.min(20,plan.minutes-5)),lowRecovery:true,targetKm:plan.target_km??plan.backyard?.targetKm??300,experience:plan.experience||'Intermediate',weekdays:plan.weekdays,basePlanId:plan.id};
}
