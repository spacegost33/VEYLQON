import {AppState,Platform,NativeModules} from 'react-native';
import * as SQLite from 'expo-sqlite';import * as Location from 'expo-location';import * as TaskManager from 'expo-task-manager';import * as Crypto from 'expo-crypto';import {ingest,elapsed} from './recorder-model';
import {distanceMetadata,hasDistanceMetadata,addDistanceMetadata,workoutNotification} from './workout-notification-model';
const TASK='nova-health-location-v1';let db;const get=()=>{if(!db){db=SQLite.openDatabaseSync('nova-health.db');db.execSync('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS fixes(owner TEXT,id TEXT,n INTEGER,v TEXT,PRIMARY KEY(owner,id,n)); CREATE TABLE IF NOT EXISTS drafts(owner TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS active(slot INTEGER PRIMARY KEY, owner TEXT NOT NULL);')}return db};
let cached=null;
export function draft(owner){
 const r=get().getFirstSync('SELECT data FROM drafts WHERE owner=?',owner);
 if(!r){cached=null;return null;}
 const d=JSON.parse(r.data);
 if(!d.points){
 const old=cached?.id===d.id&&cached.owner===owner?cached.points:[];
 const extra=get().getAllSync('SELECT v FROM fixes WHERE owner=? AND id=? AND n>=? ORDER BY n',owner,d.id,old.length).map(x=>JSON.parse(x.v));
 d.points=extra.length?old.concat(extra):old;
 cached={owner,id:d.id,points:d.points}
 }
 return d
}
// Caller owns SQLite transaction. A draft's points and metrics commit together.
function writeDraft(owner,d){
 const {points,...meta}=d;
 if(!hasDistanceMetadata(meta,points.length))Object.assign(meta,distanceMetadata(d,points));
 const count=get().getFirstSync('SELECT MAX(n) AS n FROM fixes WHERE owner=? AND id=?',owner,d.id).n??-1;
 for(let i=count+1;i<points.length;i++)get().runSync('INSERT INTO fixes VALUES(?,?,?,?)',owner,d.id,i,JSON.stringify(points[i]));
 get().runSync('INSERT OR REPLACE INTO drafts VALUES(?,?)',owner,JSON.stringify(meta));
 Object.assign(d,{distanceKm:meta.distanceKm,distancePointCount:meta.distancePointCount});
}
function put(owner,d){get().withTransactionSync(()=>writeDraft(owner,d));}
function active(){return get().getFirstSync('SELECT owner FROM active WHERE slot=1')?.owner}
let noticeLast=0,noticeKey='';
function publishWorkout(d,force=false){
 if(Platform.OS!=='android')return;
 const now=Date.now(),key=d?.id+':'+!!d?.autoPausedAt+':'+!!d?.error;
 if(!force&&noticeKey===key&&now-noticeLast<2500)return;
 const metrics=workoutNotification(d,now);if(!metrics)return;
 noticeLast=now;noticeKey=key;
 try{NativeModules.NovaWorkoutNotification?.update?.(metrics.title,metrics.body,metrics.elapsedMs,metrics.ticking,now)?.catch(()=>{});}catch{}
}
function append(owner,locations,error){
 let snapshot=null;
 get().withTransactionSync(()=>{
  // A headless callback may arrive after Pause, or from a previous owner.
  if(active()!==owner)return;
  const row=get().getFirstSync('SELECT data FROM drafts WHERE owner=?',owner);
  if(!row)return;
  const d=JSON.parse(row.data);
  if(!d.runningSince||d.submitted)return;
  if(d.points){writeDraft(owner,d);delete d.points}
  const last=get().getFirstSync('SELECT n,v FROM fixes WHERE owner=? AND id=? ORDER BY n DESC LIMIT 1',owner,d.id);
  const oldCount=last?last.n+1:0;
  // Existing v1.32 recordings lack metadata. Migrate once, not per GPS fix.
  if(!hasDistanceMetadata(d,oldCount)){
   const old=get().getAllSync('SELECT v FROM fixes WHERE owner=? AND id=? ORDER BY n',owner,d.id).map(r=>JSON.parse(r.v));
   Object.assign(d,distanceMetadata(d,old));
  }
  const points=last?[JSON.parse(last.v)]:[];
  const offset=last?.n??0;
  d.points=points;d.pointOffset=offset;
  if(error){d.error='GPS interrupted · waiting for signal';d.newSegment=true}
  else ingest(d,locations||[]);
  Object.assign(d,addDistanceMetadata(d.distanceKm,points,offset));
  delete d.points;delete d.pointOffset;
  for(let i=last?1:0;i<points.length;i++)get().runSync('INSERT INTO fixes VALUES(?,?,?,?)',owner,d.id,i+offset,JSON.stringify(points[i]));
  get().runSync('UPDATE drafts SET data=? WHERE owner=?',JSON.stringify(d),owner);
  snapshot=d;
 });
 if(snapshot?.runningSince)publishWorkout(snapshot);
 // Location task reaches a bounded limit even if the screen is closed.
 if(snapshot?.limit&&active()===owner)stop(owner).catch(()=>{});
}
TaskManager.defineTask(TASK,({data,error})=>{try{const owner=active();if(!owner)return;append(owner,data?.locations,error)}catch(e){console.error('VEYLQON location task',e?.message||String(e))}});
let stopping=null,starting=null;
export async function stop(owner){
 if(starting)try{await starting}catch{}
 if(active()&&active()!==owner)throw Error('Another account has an active activity');
 if(stopping)return stopping;
 const work=(async()=>{
  get().withTransactionSync(()=>{
   const d=draft(owner);
   if(d?.runningSince){d.elapsed=elapsed(d);d.runningSince=0;d.autoPausedAt=0;d.stationarySince=0;d.newSegment=true;writeDraft(owner,d)}
   // Disable background appends before asking Android to stop.
   get().runSync('DELETE FROM active WHERE owner=?',owner)
  });
  if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK);
 })();
 stopping=work;
 try{await work;}finally{if(stopping===work)stopping=null;}
}
export async function recover(owner){
 if(stopping)await stopping;
 const a=active();if(a&&a!==owner)await stop(a);
 const d=draft(owner),running=await Location.hasStartedLocationUpdatesAsync(TASK);
 if(d?.runningSince&&(!a||a!==owner||!running)){
  // Never add the powered-off/process-dead interval to a recovered workout.
  d.elapsed=elapsed(d,d.lastFix||d.points.at(-1)?.time||d.runningSince);
  d.runningSince=0;d.autoPausedAt=0;d.stationarySince=0;d.newSegment=true;put(owner,d);
  await stop(owner);
 }else if((!d||!d.runningSince)&&(active()===owner||running)){await stop(owner);}
 else if(d?.runningSince&&a===owner&&running){
  if(!hasDistanceMetadata(d,d.points.length))put(owner,d);
  publishWorkout(d,true);
 }
 return draft(owner)
}
export async function start(owner,type,date,options={}){
 if(starting)throw Error('GPS recording is starting');
 const work=startInternal(owner,type,date,options);starting=work;
 try{await work;}finally{if(starting===work)starting=null;}
}
async function startInternal(owner,type,date,options){
 if(stopping)await stopping;
 if(active()&&active()!==owner)throw Error('Another account is recording');
 let d=draft(owner);if(d?.submitted||d?.limit)throw Error('Save the existing activity first');if(d?.runningSince)return;
 if(!(await Location.hasServicesEnabledAsync())){if(Platform.OS==='android')await Location.enableNetworkProviderAsync().catch(()=>{});if(!(await Location.hasServicesEnabledAsync()))throw Error('Turn on location services to continue');}
 const fg=await Location.getForegroundPermissionsAsync();if(!fg.granted||(Platform.OS==='android'&&fg.android?.accuracy==='coarse')){await Location.requestForegroundPermissionsAsync();throw Error('Allow precise location, then tap Start again.')}
 const bg=await Location.getBackgroundPermissionsAsync();if(!bg.granted){await Location.requestBackgroundPermissionsAsync();throw Error('Allow location all the time in Android settings, return to Fitvyn, then tap Start again.')}
 if(AppState.currentState!=='active')throw Error('Return to Fitvyn before starting a recording.');if(!(await TaskManager.isAvailableAsync()))throw Error('Background tracking is unavailable in this build.');
 // A prior failed stop may leave an orphan Expo task; do not register another.
 if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK);
 d=d||{id:Crypto.randomUUID(),type,date,elapsed:0,points:[],autoPause:!!options.autoPause,plannedRoute:options.route||null,...(typeof options.sportLabel==='string'&&options.sportLabel.length<=60?{sportLabel:options.sportLabel}:{})};const previous={...d};
 d.runningSince=Date.now();d.finished=false;d.autoPausedAt=0;d.stationarySince=0;d.newSegment=true;d.error='';
 // Atomic persistence before GPS startup: if the process dies during launch,
 // recover() can pause the saved draft without inventing elapsed time or points.
 get().withTransactionSync(()=>{
  if(active()&&active()!==owner)throw Error('Another account is recording');
  writeDraft(owner,d);
  get().runSync('INSERT OR REPLACE INTO active(slot,owner) VALUES(1,?)',owner)
 });
 const startNotice=workoutNotification(d);
 try{
  await Location.startLocationUpdatesAsync(TASK,{accuracy:Location.Accuracy.High,distanceInterval:0,timeInterval:1800,pausesUpdatesAutomatically:false,showsBackgroundLocationIndicator:true,foregroundService:{notificationTitle:startNotice.title,notificationBody:startNotice.body,notificationColor:'#A6FF00',killServiceOnDestroy:false}});
  publishWorkout(d,true);
 }catch(e){
  // Preserve any fixes that may have arrived during startup instead of
  // rolling back to an older point array or elapsed time.
  get().withTransactionSync(()=>{
   const latest=draft(owner);
   if(latest?.id===d.id&&latest.points.length>previous.points.length){
    latest.elapsed=elapsed(latest,latest.lastFix||latest.runningSince);latest.runningSince=0;latest.autoPausedAt=0;latest.stationarySince=0;latest.newSegment=true;writeDraft(owner,latest);
   }else writeDraft(owner,previous);
   get().runSync('DELETE FROM active WHERE owner=?',owner)
  });
  try{if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK)}catch(cleanup){console.error('VEYLQON recording cleanup',cleanup?.message)}
  throw Error('Unable to start GPS recording: '+(e?.message||String(e)))
 }
}
// Mark an actual elapsed/distance point, persisted with this account's draft.
// This metadata is a local live recording split, not an invented GPS reading.
export function markLap(owner){
 get().withTransactionSync(()=>{
  if(active()!==owner)throw Error('Start a recording before marking a lap');
  const d=draft(owner);if(!d?.runningSince||d.submitted)throw Error('No active recording');
  const laps=Array.isArray(d.laps)?d.laps:[];
  if(laps.length>=500)throw Error('Lap marker limit reached');
  const item={elapsedMs:elapsed(d),distanceKm:Number(d.distanceKm)||distanceMetadata(d).distanceKm,time:Date.now()};
  putLap(owner,d,{...item},laps);
 });
 return draft(owner);
}
function putLap(owner,d,item,laps){d.laps=[...laps,item];writeDraft(owner,d);}
export function submitted(owner){const d=draft(owner);d.submitted=true;put(owner,d)}
export function remove(owner){cached=null;if(active()===owner||stopping)throw Error('Stop recording first');get().withTransactionSync(()=>{get().runSync('DELETE FROM fixes WHERE owner=?',owner);get().runSync('DELETE FROM drafts WHERE owner=?',owner)})}
export function updateDraft(owner,changes){const d=draft(owner);if(!d||d.runningSince||d.submitted)throw Error('Finish recording before editing');put(owner,{...d,title:String(changes.title||'').trim().slice(0,100),notes:String(changes.notes||'').trim().slice(0,1000),finished:true});}

// Foreground refresh complements committed headless GPS updates, including
// stale-GPS detection without asking for additional fixes until necessary.
let probing=false,lastProbe=0;
export async function probe(owner,d){
 if(!d?.runningSince||AppState.currentState!=='active'||active()!==owner)return;
 publishWorkout(d);
 if(probing||Date.now()-lastProbe<5000||Date.now()-(d.lastFix||d.runningSince)<12000)return;
 probing=true;lastProbe=Date.now();
 try{
   const fix=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
   if(active()!==owner)return;
   const current=draft(owner);
   if(current?.id===d.id&&current.runningSince&&fix.timestamp>(current.lastFix||0))append(owner,[fix],null)
 }catch{}finally{probing=false}
}
