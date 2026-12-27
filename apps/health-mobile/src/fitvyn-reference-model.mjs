import {weeklyTotals,validDate,shiftDate,activityDays} from './consistency-model.js';
import {routePoints,routeStats} from './activity-model.js';
// Preserve native GPS recorder's supported activity types. Other sports are manual.
const groups=[
 ['Foot sports','Run:Run,Trail Run:Run,Walk:Walk,Hike:Hike,Wheelchair:Workout'],
 ['Cycle sports','Ride:Cycle,Mountain Bike Ride:Cycle,Gravel Ride:Cycle,E-Bike Ride:Cycle,E-Mountain Bike Ride:Cycle,Handcycle:Cycle,Velomobile:Cycle'],
 ['Strength','Weight Training,Workout,Hybrid Racing,HIIT,Crossfit,Physiotherapy'],
 ['Racket sports','Tennis,Padel,Pickleball,Racquetball,Squash,Badminton,Table Tennis'],
 ['Water sports','Swim:Swim,Surf,Stand Up Paddling,Windsurf,Kitesurf,Kayak,Rowing,Canoe,Sailing'],
 ['Winter sports','Ice Skate,Alpine Ski,Nordic Ski,Skate Nordic Ski,Classic Nordic Ski,Backcountry Ski,Snowboard,Snowshoe'],
 ['Team sports','Football (Soccer),Basketball,Volleyball,Cricket'],
 ['Other sports','Inline Skate,Roller Ski,Rock Climb,Elliptical,Stair Stepper,Yoga,Dance,Skateboarding,Golf,Pilates']
];
const icons={Run:'run',Walk:'walk',Cycle:'bike',Hike:'hiking',Swim:'swim',Workout:'dumbbell'};
export const sportGroups=groups.map(([label,items])=>({label,items:items.split(',').map(s=>{const [label,type='Workout']=s.split(':');return {label,type,icon:icons[type],gps:['Run','Walk','Cycle','Hike'].includes(type)}})}));
export const allSports=sportGroups.flatMap(g=>g.items);
export const catalogSport=label=>allSports.find(s=>s.label===label)||null;
export function sportTitle(label,title){const t=String(title||'').trim();return (!label||!catalogSport(label)||t.startsWith(label+' — ')?t:label+' — '+(t||'activity')).slice(0,100)}
export function sportDisplay(a){return allSports.find(s=>s.type===a?.type&&String(a?.title||'').startsWith(s.label+' — '))?.label||a?.type||'Workout'}
export function catalogSearch(query='',gpsOnly=false){const q=query.trim().toLowerCase();return sportGroups.map(g=>({...g,items:g.items.filter(s=>(!gpsOnly||s.gps)&&(!q||s.label.toLowerCase().includes(q)||g.label.toLowerCase().includes(q)))})).filter(g=>g.items.length)}
export function weekHistory(activities,today,filter='All',weeks=12){
 if(!validDate(today))return [];
 const list=(activities||[]).filter(a=>!a.deleted&&validDate(a.date)&&a.date<=today&&(filter==='All'||a.type===filter)&&Number.isFinite(+a.distance)&&+a.distance>=0&&Number.isFinite(+a.minutes)&&+a.minutes>=0);
 return weeklyTotals(list,today,weeks).map(w=>{const measured=list.filter(a=>a.date>=w.start&&a.date<=w.end&&routePoints(a.route).length>1);return {...w,gain:measured.length?Math.round(measured.reduce((sum,a)=>sum+routeStats(routePoints(a.route)).gain,0)):null}});
}
export function weekStreak(activities,today){if(!validDate(today))return 0;const list=(activities||[]).filter(a=>!a.deleted&&validDate(a.date)&&a.date<=today&&+a.minutes>0),weeks=new Set(list.map(a=>shiftDate(a.date,-((new Date(a.date+'T12:00Z').getUTCDay()+6)%7))));let monday=shiftDate(today,-((new Date(today+'T12:00Z').getUTCDay()+6)%7)),n=0;if(!weeks.has(monday))monday=shiftDate(monday,-7);while(weeks.has(monday)&&n<weeks.size){n++;monday=shiftDate(monday,-7)}return n}
export function weekDayMarks(activities,today){if(!validDate(today))return [];const mon=shiftDate(today,-((new Date(today+'T12:00Z').getUTCDay()+6)%7)),days=activityDays((activities||[]).filter(a=>!a.deleted&&a.date<=today&&+a.minutes>0));return Array.from({length:7},(_,i)=>{const date=shiftDate(mon,i);return {date,done:days.has(date),current:date===today}})}
export const activitySearch=(list,query='')=>(list||[]).filter(a=>!a.deleted&&[a.title,a.date,a.type,a.notes,sportDisplay(a)].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase()))).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
export function duration(minutes){const s=Math.max(0,Math.round((+minutes||0)*60)),h=Math.floor(s/3600);return (h?h+'h ':'')+Math.floor(s%3600/60)+'m'+(s%60?' '+s%60+'s':'')}
export const membershipActive=(state,now=Date.now())=>state?.active===true&&Number.isFinite(Date.parse(state.expiresAt))&&Date.parse(state.expiresAt)>now;
export const money=paise=>Number.isSafeInteger(paise)&&paise>=0?'₹'+(paise/100).toLocaleString('en-IN',{minimumFractionDigits:paise%100?2:0,maximumFractionDigits:2}):'—';
export function routeFilters(routes,{length='Any',elevation='Any',surface='Any',difficulty='Any'}={}){return (routes||[]).filter(r=>{
 const km=Number(r.distance);if(!Number.isFinite(km)||km<=0)return false;
 if(length==='Under 5 km'&&km>=5||length==='5–10 km'&&(km<5||km>10)||length==='Over 10 km'&&km<=10)return false;
 if(elevation!=='Any'){const d=r.elevation;if(!Array.isArray(d)||d.length<2||d.some(p=>!Number.isFinite(p.m)))return false;const g=d.slice(1).reduce((n,p,i)=>n+Math.max(0,p.m-d[i].m),0);if(elevation==='Under 100 m'&&g>=100||elevation==='100 m or more'&&g<100)return false}
 // Surface and difficulty require explicit metadata; never infer them from imagery.
 return (surface==='Any'||String(r.surface||'').toLowerCase()===surface.toLowerCase())&&(difficulty==='Any'||String(r.difficulty||'').toLowerCase()===difficulty.toLowerCase());
})}
// Budget-phone list previews use bounded normalized geometry rather than starting a native map for every row.
// Coordinates remain in the owner's local activity context and are not sent to a tile provider for this preview.
export function activityPreviewTrace(points,limit=72){
 if(!Array.isArray(points)||points.length<2)return [];
 const valid=points.filter(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon));if(valid.length<2)return [];
 const lat=valid.map(p=>p.lat),lon=valid.map(p=>p.lon),latMin=Math.min(...lat),latMax=Math.max(...lat),lonMin=Math.min(...lon),lonMax=Math.max(...lon),cos=Math.max(.01,Math.cos((latMin+latMax)*Math.PI/360)),scale=Math.max(latMax-latMin,(lonMax-lonMin)*cos,1e-9),stride=Math.max(1,Math.ceil((valid.length-1)/Math.max(2,limit-1))),out=[];let segment=false;
 for(let i=0;i<valid.length;i++){segment||=!!valid[i].segment;if(i%stride===0||i===valid.length-1){out.push({x:(valid[i].lon-lonMin)*cos/scale,y:(latMax-valid[i].lat)/scale,segment});segment=false}}
 return out;
}
