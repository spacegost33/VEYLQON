// Dashboard summaries use only the synchronized activity records supplied by Health.
export function recentTraining(activities,today){
 const date=Date.parse(today+'T12:00:00Z');
 if(!Number.isFinite(date))return {distance:0,minutes:0,count:0,days:[]};
 const days=Array.from({length:7},(_,i)=>{const d=new Date(date+(i-6)*86400000);return {date:d.toISOString().slice(0,10),label:['S','M','T','W','T','F','S'][d.getUTCDay()],km:0}});
 const index=new Map(days.map(d=>[d.date,d]));
 const positive=n=>Number.isFinite(Number(n))?Math.max(0,Number(n)):0;
 let distance=0,minutes=0,count=0;
 for(const a of activities){if(a.deleted||!index.has(a.date))continue;const km=positive(a.distance);index.get(a.date).km+=km;distance+=km;minutes+=positive(a.minutes);count++;}
 return {distance,minutes,count,days};
}
