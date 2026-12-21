import * as SQLite from 'expo-sqlite';
import {request} from './api';
let db;
function open(){
 if(!db){
 db=SQLite.openDatabaseSync('nova-sync.db');
 db.execSync(`PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS snapshots(owner TEXT,k TEXT,v TEXT,stamp INTEGER,PRIMARY KEY(owner,k));
 CREATE TABLE IF NOT EXISTS offline_model_settings(k TEXT PRIMARY KEY,v TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS offline_coach(owner TEXT,id TEXT,v TEXT,stamp INTEGER,PRIMARY KEY(owner,id));
 CREATE TABLE IF NOT EXISTS outbox(owner TEXT,id TEXT,v TEXT,error TEXT,stamp INTEGER,PRIMARY KEY(owner,id));`);
 }
 return db;
}
export function read(owner,k,fallback=null){
 try{const r=open().getFirstSync('SELECT v FROM snapshots WHERE owner=? AND k=? AND stamp>?',owner,k,Date.now()-86400000);if(r)return JSON.parse(r.v)}catch{}
 return fallback;
}
export function remember(owner,k,data){
 try{const v=JSON.stringify(data);if(v.length<3500000)open().runSync('INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?)',owner,k,v,Date.now())}catch{}
}
export function clear(owner){open().runSync('DELETE FROM offline_coach WHERE owner=?',owner);open().runSync('DELETE FROM snapshots WHERE owner=? AND k<>?',owner,'auto')}
export function size(owner){return open().getFirstSync('SELECT SUM(length(CAST(v AS BLOB))) AS n FROM snapshots WHERE owner=?',owner).n||0}
export function enqueue(owner,body){open().runSync("INSERT OR IGNORE INTO outbox VALUES(?,?,?,'',?)",owner,body.sessionId,JSON.stringify(body),Date.now())}
export function pending(owner){return open().getAllSync('SELECT * FROM outbox WHERE owner=? ORDER BY stamp',owner)}
const running=new Map();
export function flush(owner,token){
 if(running.has(owner))return running.get(owner);
 const job=(async()=>{
 let count=0;
 for(const row of pending(owner)){
 try{
 const result=await request('/api/health/activity-session',token,'POST',JSON.parse(row.v));
 if(!result?.id)throw Error('No server confirmation');
 open().runSync('DELETE FROM outbox WHERE owner=? AND id=?',owner,row.id);
 remember(owner,'last',new Date().toLocaleString());count++;
 }catch(e){open().runSync('UPDATE outbox SET error=? WHERE owner=? AND id=?',String(e.message).slice(0,150),owner,row.id);if(!e.status||e.status===401)break}
 }
 return count
 })().finally(()=>running.delete(owner));
 running.set(owner,job);return job
}
export function auto(id){return open().getFirstSync("SELECT v FROM snapshots WHERE owner=? AND k='auto'",id)?.v!=='false'}
export function forget(owner,k){try{open().runSync('DELETE FROM snapshots WHERE owner=? AND k=?',owner,k)}catch{}}

export function offlineThreads(owner){return open().getAllSync('SELECT v FROM offline_coach WHERE owner=? ORDER BY stamp DESC',owner).map(r=>JSON.parse(r.v))}
export function saveOfflineThread(owner,thread){if(!owner||!thread?.id)throw Error('Missing local account');open().runSync('INSERT OR REPLACE INTO offline_coach VALUES(?,?,?,?)',owner,thread.id,JSON.stringify(thread),Date.now());open().runSync('DELETE FROM offline_coach WHERE owner=? AND id NOT IN (SELECT id FROM offline_coach WHERE owner=? ORDER BY stamp DESC LIMIT 50)',owner,owner)}
export function deleteOfflineThread(owner,id){open().runSync('DELETE FROM offline_coach WHERE owner=? AND id=?',owner,id)}

// Public model selection belongs to the device, independently of signed-in accounts.
export function preferredOfflineModel(){try{return open().getFirstSync("SELECT v FROM offline_model_settings WHERE k='selected'")?.v||null}catch{return null}}
export function setPreferredOfflineModel(id){try{if(id)open().runSync("INSERT OR REPLACE INTO offline_model_settings VALUES('selected',?)",id);else open().runSync("DELETE FROM offline_model_settings WHERE k='selected'")}catch{}}
