// One geometry source for the seven genuine week marks. No invented steps, calories or scores.
export function rhythmGeometry(days,diameter=112){
 const marks=Array.from({length:7},(_,i)=>Boolean(days?.[i]?.done));
 const size=Number.isFinite(diameter)?Math.min(180,Math.max(72,diameter)):112;
 const radius=size*.34,center=size/2;
 return {size,activeCount:marks.filter(Boolean).length,marks:marks.map((active,i)=>{const angle=-Math.PI/2+i*2*Math.PI/7;return {active,x:center+radius*Math.cos(angle),y:center+radius*Math.sin(angle),angle:angle*180/Math.PI+90}})};
}
export function shouldAnimateRhythm({reduceMotion,appActive,visible=true}){return reduceMotion===false&&appActive===true&&visible===true}
