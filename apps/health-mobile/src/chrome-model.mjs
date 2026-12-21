export function counterParts(value){
 const text=String(value??'');
 const m=/^((?:Level |Lv\. )?)(-?\d[\d,]*(?:\.\d+)?)(\s*(?:km|mi|m|h|min|kcal|XP|days?|%|km\/h)?)$/.exec(text);
 if(!m)return null;
 const raw=m[2].replace(/,/g,''),number=Number(raw);
 if(!Number.isFinite(number))return null;
 return {text,number,prefix:m[1],suffix:m[3],decimals:raw.split('.')[1]?.length||0,grouped:m[2].includes(',')};
}
export function counterText(p,fraction){if(!p)return '';if(fraction>=1)return p.text;const v=p.number*Math.max(0,Math.min(1,fraction));return p.prefix+(p.grouped?v.toLocaleString('en-US',{minimumFractionDigits:p.decimals,maximumFractionDigits:p.decimals}):v.toFixed(p.decimals))+p.suffix;}
export function sportMatches(a,sport){if(sport==='All')return true;const type=String(a.type||'').toLowerCase();return ({Running:/run|jog/,Cycling:/rid|cycl|bike/,Swimming:/swim/,Workout:/workout|strength|gym/,Walking:/walk|hik/}[sport]||/$^/).test(type);}
export function workoutTotals(list){return list.reduce((s,a)=>({distance:s.distance+Math.max(0,Number(a.distance)||0),minutes:s.minutes+Math.max(0,Number(a.minutes)||0),count:s.count+1}),{distance:0,minutes:0,count:0});}
