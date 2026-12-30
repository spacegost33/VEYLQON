import * as SQLite from 'expo-sqlite';
// Separate disposable cache; never clear recordings, drafts or sync outbox.
let db;
function open(){
 if(!db){db=SQLite.openDatabaseSync('fitvyn-display-cache-v1.db');db.execSync('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS read_cache(origin TEXT NOT NULL,owner TEXT NOT NULL,path TEXT NOT NULL,value TEXT NOT NULL,stamp INTEGER NOT NULL,PRIMARY KEY(origin,owner,path));')}
 return db;
}
export const readCacheStorage={
 get(origin,owner,path){
  const row=open().getFirstSync('SELECT value,stamp FROM read_cache WHERE origin=? AND owner=? AND path=? AND stamp>?',origin,owner,path,Date.now()-86400000);
  return row?{data:JSON.parse(row.value),stamp:row.stamp}:null;
 },
 put(origin,owner,path,row){
  const data=JSON.stringify(row.data);if(data.length>250000)return;
  const d=open();d.runSync('INSERT OR REPLACE INTO read_cache(origin,owner,path,value,stamp) VALUES(?,?,?,?,?)',origin,owner,path,data,row.stamp);
  d.runSync('DELETE FROM read_cache WHERE stamp<?',Date.now()-86400000);
  d.runSync('DELETE FROM read_cache WHERE rowid NOT IN (SELECT rowid FROM read_cache ORDER BY stamp DESC LIMIT 80)');
 },
 clear(origin,owner){open().runSync('DELETE FROM read_cache WHERE origin=? AND owner=?',origin,owner)}
};
