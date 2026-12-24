// Stable Life OS web: active Shop and Learn also have dedicated web workspaces.
// Other specialized product operations remain in their separate apps.
export const appServices = [
 ['health','VEYLQON Health','Activities, fitness and training progress'],
 ['ai','VEYLQON AIR','Your standalone voice assistant and conversational AI'],
 ['learn','VEYLQON Learn','Courses, study and focus progress'],
 ['finance','VEYLQON Finance','Personal finance overview'],
 ['pay','VEYLQON Pay','Recorded payments and invoices'],
 ['cloud','VEYLQON Cloud','Personal storage overview'],
 ['connect','VEYLQON Connect','Communication activity'],
 ['meet','VEYLQON Meet','Meeting history'],
 ['store','VEYLQON Shop','Dropshipping and local retailer marketplace'],
 ['developer','VEYLQON Developer','Project and testing progress']
];
const ids = new Set(appServices.map(([id])=>id));
export function serviceForRecord(kind='') {
 if(['lo.focus','lo.focusprefs'].includes(kind))return 'learn';
 return ({nh:'health',nl:'learn',nf:'finance',np:'pay',nm:'meet',ns:'store',nd:'developer',ai:'ai','cloud':'cloud'})[kind.split('.')[0]]||null;
}
export function webRoute(pid,sid){
 if(pid==='life'&&sid==='focus')return ['learn','hub'];
 if(pid==='health'&&sid==='gps')return [pid,sid];
 if(pid==='learn'||pid==='store')return [pid,sid||'hub'];
 if(ids.has(pid))return [pid,'hub'];
 if(pid==='money')return ['finance','hub'];
 return [pid,sid];
}
export function webProduct(p,renderSummary){
 if(p.id==='learn'||p.id==='store')return p;
 if(p.id==='health')return {...p,hiddenSections:[],sections:[['hub','Progress overview',c=>renderSummary(c,p.id)],...p.sections.filter(([id])=>id==='gps')]};
 if(ids.has(p.id))return {...p,hiddenSections:[],sections:[['hub','Progress overview',c=>renderSummary(c,p.id)]]};
 if(p.id==='life')return {...p,sections:p.sections.filter(([id])=>id!=='focus')};
 return p;
}
const numeric=v=>Number.isFinite(Number(v))?Number(v):0;
const total=(rows,key)=>rows.reduce((n,r)=>n+numeric(r[key]),0);
const round=v=>Math.round(v*100)/100;
const latest=(rows,key='date')=>rows.slice().sort((a,b)=>String(b[key]||b.updated||'').localeCompare(String(a[key]||a.updated||''))).slice(0,6);
const count=(rows,predicate)=>rows.filter(predicate).length;
const metric=(label,value)=>({label,value});
const item=(title,detail)=>({title:String(title||'Untitled'),detail:String(detail||'')});
export function overviewModel(records,extra={},day=''){
 const active=records.filter(r=>!r.deleted), get=k=>active.filter(r=>r.kind===k), has=id=>active.some(r=>serviceForRecord(r.kind)===id), out={};
 const set=(id,metrics,recent=[],data=has(id))=>{out[id]={hasData:!!data,metrics,recent};};
 const activities=get('nh.activities'), workouts=get('nh.workouts'), training=get('nh.training'), quests=get('nh.questlogs'), won=count(quests,x=>numeric(x.target)>0&&numeric(x.actual)>=numeric(x.target));
 const runs=activities.filter(x=>x.type==='Run'), upcoming=training.filter(x=>!x.done&&x.date>=day).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,4);
 set('health',[metric('Recorded activities',activities.length),metric('Running distance',round(total(runs,'distance'))+' km'),metric('Total recorded distance',round(total(activities,'distance'))+' km'),metric('Activity minutes',round(total(activities,'minutes'))),metric('Workout sessions',workouts.length),metric('Completed quest days',won),metric('Quest level',1+Math.floor(won/5)),metric('Completed training sessions',count(training,x=>x.done))],latest(activities).map(x=>item(x.title,`${x.date||''} · ${x.type||'Activity'} · ${numeric(x.distance)} km · ${numeric(x.minutes)} min · ${x.source||'Recorded'}`)));
 out.health.upcoming=upcoming.map(x=>item(x.title,`${x.date} · ${numeric(x.distance)} km target · ${numeric(x.minutes)} min`));
 out.health.achievements=[...(activities.length?['First recorded activity']:[]),...(runs.some(x=>numeric(x.distance)>=5)?['5 km recorded run']:[]),...(runs.some(x=>numeric(x.distance)>=10)?['10 km recorded run']:[]),...(won?['First completed quest day']:[])];
 const courses=get('nl.courses'), focus=get('lo.focus').filter(x=>x.mode!=='Break'), completed=count(courses,x=>numeric(x.total)>0&&numeric(x.completed)>=numeric(x.total));
 set('learn',[metric('Saved courses',courses.length),metric('Completed courses',completed),metric('Completed lessons',total(courses,'completed')),metric('Study / focus minutes',round(total(focus,'minutes'))),metric('Completed assignments',count(get('nl.assignments'),x=>x.done)),metric('Practice sessions',get('nl.results').length)],latest(courses,'updated').map(x=>item(x.title,`${numeric(x.completed)} / ${numeric(x.total)} lessons completed`)));
 out.learn.achievements=completed?['First completed course']:[];
 const tx=get('nf.transactions'),money=v=>'₹'+round(v).toLocaleString('en-IN',{maximumFractionDigits:2});
 set('finance',[metric('Tracked accounts',get('nf.accounts').length),metric('Recorded income',money(total(tx.filter(x=>x.type==='Income'),'amount'))),metric('Recorded expenses',money(total(tx.filter(x=>x.type==='Expense'),'amount'))),metric('Budgets',get('nf.budgets').length),metric('Savings allocations',money(total(get('nf.savings'),'saved')))],latest(tx).map(x=>item(x.title,`${x.date||''} · ${x.type||''} · ${money(numeric(x.amount))}`)));
 const payments=get('np.records');set('pay',[metric('Manual payment records',payments.length),metric('Recorded sent',money(total(payments.filter(x=>x.direction==='Sent'),'amount'))),metric('Recorded received',money(total(payments.filter(x=>x.direction==='Received'),'amount'))),metric('Invoices / requests',get('np.invoices').length)],latest(payments).map(x=>item(x.title,`${x.date||''} · ${x.direction||''} · ${money(numeric(x.amount))}`)));
 const x=key=>numeric(extra[key]);
 set('cloud',[metric('Owned files',x('files')),metric('Stored data',round(x('bytes')/1048576)+' MiB'),metric('Folders',x('folders')),metric('Shared with you',x('shares'))],[],x('files')+x('folders')+x('shares')>0);
 set('connect',[metric('Sent messages',x('sent')),metric('Received messages',x('received')),metric('Joined communities',x('groups'))],[],x('sent')+x('received')+x('groups')>0);
 set('meet',[metric('Recorded meeting rooms',x('rooms')),metric('Scheduled meetings',get('nm.schedule').length)],[],has('meet')||x('rooms')>0);
 set('store',[metric('Owned listings',x('listings')),metric('Orders placed',x('orders')),metric('Recorded seller orders',x('sales')),metric('Wishlist entries',get('ns.wishlist').length)],[],has('store')||x('listings')+x('orders')+x('sales')>0);
 set('developer',[metric('Projects',get('nd.projects').length),metric('Open issues',count(get('nd.issues'),x=>x.status!=='Closed')),metric('Passed test records',count(get('nd.tests'),x=>x.status==='Passed')),metric('Deployed projects',count(get('nd.projects'),x=>x.status==='Deployed'))],latest(get('nd.projects'),'updated').map(x=>item(x.title,x.status)));
 set('ai',[metric('Saved conversations',get('ai.chats').length),metric('Saved outputs',get('ai.artifacts').length),metric('Saved prompts',get('ai.prompts').length)],[]);
 return out;
}
// A legacy record is not proof that a native app has been installed or connected.
export function serviceState({hasData=false,connected=false,released=false}={}){
 return {connection:connected?(hasData?'Connected':'Connected · no activity'):hasData?'Existing data · mobile not connected':'Not connected',release:released?'Available':'Coming soon'};
}
