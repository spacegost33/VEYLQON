import {AppState,Platform} from 'react-native';
import * as SQLite from 'expo-sqlite';import * as Location from 'expo-location';import * as TaskManager from 'expo-task-manager';import * as Crypto from 'expo-crypto';import {ingest,elapsed} from './recorder-model';
const TASK='nova-health-location-v1';let db;const get=()=>{if(!db){db=SQLite.openDatabaseSync('nova-health.db');db.execSync('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS fixes(owner TEXT,id TEXT,n INTEGER,v TEXT,PRIMARY KEY(owner,id,n)); CREATE TABLE IF NOT EXISTS drafts(owner TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS active(slot INTEGER PRIMARY KEY, owner TEXT NOT NULL);')}return db};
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
function put(owner,d){
 const {points,...meta}=d;
 get().withTransactionSync(()=>{
 const count=get().getFirstSync('SELECT MAX(n) AS n FROM fixes WHERE owner=? AND id=?',owner,d.id).n??-1;
 for(let i=count+1;i<points.length;i++)get().runSync('INSERT INTO fixes VALUES(?,?,?,?)',owner,d.id,i,JSON.stringify(points[i]));
 get().runSync('INSERT OR REPLACE INTO drafts VALUES(?,?)',owner,JSON.stringify(meta))
 })
}
function append(owner,locations,error){
 const row=get().getFirstSync('SELECT data FROM drafts WHERE owner=?',owner);
 if(!row)return;
 const d=JSON.parse(row.data);
 if(!d.runningSince)return;
 if(d.points){put(owner,d);delete d.points}
 const last=get().getFirstSync('SELECT n,v FROM fixes WHERE owner=? AND id=? ORDER BY n DESC LIMIT 1',owner,d.id);
 const points=last?[JSON.parse(last.v)]:[];
 const offset=last?.n??0;
 d.points=points;d.pointOffset=offset;
 if(error){d.error='GPS interrupted · waiting for signal';d.newSegment=true}
 else ingest(d,locations||[]);
 delete d.points;delete d.pointOffset;
 get().withTransactionSync(()=>{
 for(let i=last?1:0;i<points.length;i++)get().runSync('INSERT INTO fixes VALUES(?,?,?,?)',owner,d.id,i+offset,JSON.stringify(points[i]));
 get().runSync('UPDATE drafts SET data=? WHERE owner=?',JSON.stringify(d),owner)
 })
}
function active(){return get().getFirstSync('SELECT owner FROM active WHERE slot=1')?.owner}
TaskManager.defineTask(TASK,({data,error})=>{try{const owner=active();if(!owner)return;append(owner,data?.locations,error)}catch(e){console.error('VEYLQON location task',e?.message||String(e))}});
export async function stop(owner){if(active()&&active()!==owner)throw Error('Another account has an active activity');const d=draft(owner);if(d?.runningSince){d.elapsed=elapsed(d);d.runningSince=0;d.autoPausedAt=0;d.stationarySince=0;put(owner,d)}get().runSync('DELETE FROM active WHERE owner=?',owner);if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK)}
export async function recover(owner){const a=active();if(a&&a!==owner)await stop(a);const d=draft(owner);if(d?.runningSince&&(!a||!(await Location.hasStartedLocationUpdatesAsync(TASK)))){d.elapsed=elapsed(d,d.lastFix||d.points.at(-1)?.time||d.runningSince);d.runningSince=0;put(owner,d);await stop(owner)}if(d&&!d.runningSince&&active()===owner)await stop(owner);return draft(owner)}
export async function start(owner,type,date,options={}){if(active()&&active()!==owner)throw Error('Another account is recording');let d=draft(owner);if(d?.submitted||d?.limit)throw Error('Save the existing activity first');if(d?.runningSince)return;if(!(await Location.hasServicesEnabledAsync())){if(Platform.OS==='android')await Location.enableNetworkProviderAsync().catch(()=>{});if(!(await Location.hasServicesEnabledAsync()))throw Error('Turn on location services to continue');}const fg=await Location.getForegroundPermissionsAsync();if(!fg.granted||(Platform.OS==='android'&&fg.android?.accuracy==='coarse')){await Location.requestForegroundPermissionsAsync();throw Error('Allow precise location, then tap Start again.')}const bg=await Location.getBackgroundPermissionsAsync();if(!bg.granted){await Location.requestBackgroundPermissionsAsync();throw Error('Allow location all the time in Android settings, return to VEYLQON Health, then tap Start again.')}if(AppState.currentState!=='active')throw Error('Return to VEYLQON Health before starting a recording.');if(!(await TaskManager.isAvailableAsync()))throw Error('Background tracking is unavailable in this build.');d=d||{id:Crypto.randomUUID(),type,date,elapsed:0,points:[],autoPause:!!options.autoPause,plannedRoute:options.route||null};const previous={...d};d.runningSince=Date.now();d.finished=false;d.autoPausedAt=0;d.stationarySince=0;d.newSegment=true;d.error='';try{await Location.startLocationUpdatesAsync(TASK,{accuracy:Location.Accuracy.High,distanceInterval:0,timeInterval:1800,pausesUpdatesAutomatically:false,showsBackgroundLocationIndicator:true,foregroundService:{notificationTitle:'VEYLQON Health recording',notificationBody:'Your activity is being recorded. Open VEYLQON Health to pause or finish.',notificationColor:'#A6FF00',killServiceOnDestroy:false}});put(owner,d);get().runSync('INSERT OR REPLACE INTO active(slot,owner) VALUES(1,?)',owner)}catch(e){put(owner,previous);get().runSync('DELETE FROM active WHERE owner=?',owner);try{if(await Location.hasStartedLocationUpdatesAsync(TASK))await Location.stopLocationUpdatesAsync(TASK)}catch(cleanup){console.error('VEYLQON recording cleanup',cleanup?.message)}throw Error('Unable to start GPS recording: '+(e?.message||String(e)))}}
export function submitted(owner){const d=draft(owner);d.submitted=true;put(owner,d)}
export function remove(owner){cached=null;if(active()===owner)throw Error('Stop recording first');get().runSync('DELETE FROM fixes WHERE owner=?',owner);get().runSync('DELETE FROM drafts WHERE owner=?',owner)}

export function updateDraft(owner,changes){const d=draft(owner);if(!d||d.runningSince||d.submitted)throw Error('Finish recording before editing');put(owner,{...d,title:String(changes.title||'').trim().slice(0,100),notes:String(changes.notes||'').trim().slice(0,1000),finished:true});}

// A stalled Android background task should not leave a visible run without fixes.
let probing=false,lastProbe=0;
export async function probe(owner,d){
 if(!d?.runningSince||probing||AppState.currentState!=='active'||Date.now()-lastProbe<5000||
    Date.now()-(d.lastFix||d.runningSince)<12000||active()!==owner)return;
 probing=true;lastProbe=Date.now();
 try{
   const fix=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.High});
   if(active()!==owner)return;
   const current=draft(owner);
   if(current?.id===d.id&&current.runningSince&&fix.timestamp>(current.lastFix||0))append(owner,[fix],null)
 }catch{}finally{probing=false}
}
