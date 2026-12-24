import {test} from 'node:test';
import assert from 'node:assert/strict';
import {marketplaceCatalog,refreshReleases,validateReleaseCatalog,watchMarketplaceCatalog} from '../web/core/app-downloads.js';
import {marketplaceListings,activeMarketplaceDevelopment} from '../web/core/marketplace.js';
const url=(id,version='1.33.3')=>{const names={life:['life-os','VEYLQON-Life-OS'],health:['health','VEYLQON-Health'],ai:['air','VEYLQON-AIR'],learn:['learn','VEYLQON-Learn']};const [tag,name]=names[id];return 'https://github.com/spacegost33/VEYLQON/releases/download/'+tag+'-android-v'+version+'/'+name+'-'+version+'.apk';};
const release=(id,version='1.33.3')=>({version,url:url(id,version)});
test('released bootstrap covers exactly the three publicly published signed v1.33.3 apps',()=>{
 const s=marketplaceCatalog();
 assert.equal(s.stale,true);
 assert.equal(s.checkedAt,null);
 assert.deepEqual(activeMarketplaceDevelopment,['learn','store']);
 assert.deepEqual(marketplaceListings(s).map(a=>a.id),['life','health','ai','learn','store']);
 for(const id of ['life','health','ai'])assert.deepEqual(s.releases[id],release(id));
 for(const id of ['learn','store'])assert.equal(marketplaceListings(s).find(a=>a.id===id).availability,'development');
});
test('network failure preserves published downloads, verified release auto-lists future apps, fresh removal hides them',async()=>{
 const originalFetch=globalThis.fetch,originalNow=Date.now;
 let now=originalNow(),response='fail',observed=[],unsubscribe;
 Date.now=()=>now;
 globalThis.fetch=async()=>{
  if(response==='fail')throw new Error('offline');
  return {ok:true,json:async()=>response};
 };
 try{
  unsubscribe=watchMarketplaceCatalog(s=>observed.push(s));
  await refreshReleases();
  assert.deepEqual(marketplaceListings(observed.at(-1)).map(a=>a.id),['life','health','ai','learn','store']);
  response={checkedAt:'2026-12-23T15:46:00Z',stale:true,releases:{health:release('health','1.22.0')}};
  now+=300001;await refreshReleases();
  assert.equal(marketplaceCatalog().releases.health.version,'1.33.3');
  response={checkedAt:'2026-12-23T15:46:00Z',stale:false,releases:{life:release('life'),health:release('health'),ai:release('ai'),learn:release('learn'),store:{version:'1.33.3',url:'https://untrusted.example/VEYLQON-Shop.apk'}}};
  now+=300001;await refreshReleases();
  assert.deepEqual(marketplaceListings(observed.at(-1)).map(a=>a.id),['life','health','ai','learn','store']);
  assert.equal(marketplaceCatalog().stale,false);
  assert.equal(marketplaceListings(marketplaceCatalog()).find(a=>a.id==='learn').availability,'released');
  assert.equal(marketplaceListings(marketplaceCatalog()).find(a=>a.id==='store').availability,'development');
  unsubscribe();
  const count=observed.length;
  response={checkedAt:'2026-12-24T00:00:00Z',stale:false,releases:{life:release('life'),health:release('health'),ai:release('ai')}};
  now+=300001;await refreshReleases();
  assert.deepEqual(marketplaceListings(marketplaceCatalog()).map(a=>a.id),['life','health','ai','learn','store']);
  assert.equal(observed.length,count);
  assert.equal(marketplaceListings(marketplaceCatalog()).find(a=>a.id==='learn').availability,'development');
 }finally{unsubscribe?.();Date.now=originalNow;globalThis.fetch=originalFetch;}
});
