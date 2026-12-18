// Aggregates only stored activities. No claim of GPS verification or physiological recovery.
export function monthSummary(activities,month,sport='All'){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Invalid month');
 const rows=(activities||[]).filter(a=>!a.deleted&&a.date?.slice(0,7)===month&&(sport==='All'||a.sport===sport));
 const days=new Map();let distanceKm=0,minutes=0;
 for(const a of rows){const distance=Math.max(0,Number(a.distance)||0),duration=Math.max(0,Number(a.minutes)||0);distanceKm+=distance;minutes+=duration;days.set(a.date,(days.get(a.date)||0)+distance);}
 return {month,sport,activities:rows.length,activeDays:days.size,distanceKm:Number(distanceKm.toFixed(3)),minutes:Number(minutes.toFixed(1)),daily:[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,km])=>({date,km:Number(km.toFixed(3))}))};
}
export function monthFromOffset(base,offset){const [y,m]=base.slice(0,7).split('-').map(Number);const d=new Date(Date.UTC(y,m-1+offset,1));return d.toISOString().slice(0,7);}
