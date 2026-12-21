// Deterministic planning utilities. A completed GPS loop is never inferred from a plan.
export const BACKYARD_LOOP_KM=6.706;
export function backyardTarget(distanceKm=300){
 const km=Number(distanceKm);if(!Number.isFinite(km)||km<=0||km>1000)throw Error('Target distance must be between 0 and 1000 km');
 const loops=Math.ceil(km/BACKYARD_LOOP_KM);
 return {loopKm:BACKYARD_LOOP_KM,targetKm:km,loops,distanceKm:Number((loops*BACKYARD_LOOP_KM).toFixed(3)),hours:loops,rule:'One 6.706 km loop starts each hour; finishing before the next bell allows rest.'};
}
export function coachPlan(input={}){
 const goal=['5K','10K','Half Marathon','Marathon','Backyard Ultra','Endurance','General fitness'].includes(input.goal)?input.goal:'Endurance';
 const days=Number(input.days);if(!Number.isInteger(days)||days<2||days>6)throw Error('Training days must be 2–6');
 const minutes=Number(input.minutes);if(!Number.isInteger(minutes)||minutes<10||minutes>180)throw Error('Minutes must be 10–180');
 const lowRecovery=input.lowRecovery===true;
 const templates=goal==='Backyard Ultra'?['Easy conversational run','Mobility and strength','Easy run or walk','Rest and recovery','Easy conversational run','Long easy time-on-feet','Rest and recovery']:['Easy aerobic activity','Strength and mobility','Easy aerobic activity','Rest and recovery','Easy aerobic activity','Optional easy longer session','Rest and recovery'];
 if(['5K','10K','Half Marathon','Marathon'].includes(goal)){templates[0]='Easy conversational run';templates[2]='Easy run with gentle strides if recovered';templates[5]='Long easy run / walk';}
 const allowed=[0,1,2,4,5,3].slice(0,lowRecovery?Math.min(days,3):days);
 const schedule=templates.map((title,i)=>({weekday:i,title:allowed.includes(i)?title:'Rest and recovery',minutes:allowed.includes(i)?Math.min(minutes,i===5?180:90):0}));
 if(lowRecovery)for(const d of schedule)if(d.minutes){d.title='Gentle walk or mobility; skip if unwell';d.minutes=Math.min(20,d.minutes)}
 return {goal,days,minutes,lowRecovery,schedule,warning:'Template only, not an individualized prescription. Confirm changes before saving. Stop if injured or unwell.',backyard:goal==='Backyard Ultra'?backyardTarget(Number(input.targetKm)||300):null};
}
export function validateCoachSave(data){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid plan');
 if(typeof data.confirmed!=='boolean'||!data.confirmed)throw Error('Confirm the plan before saving');
 return coachPlan(data);
}
