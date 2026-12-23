import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newerAirVersion,selectAirUpdate,checkAirUpdate} from '../src/release-update.mjs';
const release=(version='1.33.4')=>({version,url:'https://github.com/spacegost33/VEYLQON/releases/download/air-android-v'+version+'/VEYLQON-AIR-'+version+'.apk',size:22000000});
const catalog=r=>({checkedAt:'2026-12-23T13:20:00Z',stale:false,releases:{ai:r}});
test('AIR version comparison is numeric and accepts only newer verified public branded APK',()=>{
 assert.equal(newerAirVersion('1.33.10','1.33.3'),true);
 assert.deepEqual(selectAirUpdate(catalog(release()),'1.33.3'),release());
 assert.equal(selectAirUpdate(catalog(release('1.33.3')),'1.33.3'),null);
 assert.equal(selectAirUpdate(catalog(release('1.33.2')),'1.33.3'),null);
 assert.equal(selectAirUpdate(catalog({...release(),version:'1.33.4-beta'}),'1.33.3'),null);
 assert.equal(selectAirUpdate({...catalog(release()),stale:true},'1.33.3'),null);
 assert.equal(selectAirUpdate({...catalog(release()),checkedAt:null},'1.33.3'),null);
});
test('catalog rejects research builds, non-AIR downloads, wrong tag, URL redirection and unsafe sizes',()=>{
 const r=release();
 for(const url of [r.url.replace('.apk','-OwnerTest.apk'),r.url.replace('VEYLQON-AIR','NOVA-AI'),r.url.replace('VEYLQON-AIR','VEYLQON-Health'),r.url.replace('air-android','health-android'),r.url+'?x=1',r.url.replace('github.com','github.com.evil.test'),r.url.replace('1.33.4.apk','1.33.5.apk')])assert.equal(selectAirUpdate(catalog({...r,url}),'1.33.3'),null,url);
 assert.equal(selectAirUpdate(catalog({...r,size:-1}),'1.33.3'),null);
 assert.equal(selectAirUpdate(catalog({...r,size:100000000}),'1.33.3'),null);
 const branded={...r,url:r.url.replace('VEYLQON-AIR','NOVA-AI'),brandedUrl:r.url,brandedSize:r.size};
 assert.deepEqual(selectAirUpdate(catalog(branded),'1.33.3'),r);
});
test('release check is public and sends no token or account data',async()=>{
 const r=release();let calls=0;
 const result=await checkAirUpdate({origin:'https://veylqon.example',installed:'1.33.3',fetcher:async(url,req)=>{
  calls++;assert.equal(url,'https://veylqon.example/api/app-releases');assert.equal(req.credentials,'omit');assert.equal(req.headers.Authorization,undefined);return {ok:true,json:async()=>catalog(r)};
 }});
 assert.equal(calls,1);assert.deepEqual(result,r);
 await assert.rejects(checkAirUpdate({origin:'https://veylqon.example',installed:'1.33.3',fetcher:async()=>({ok:true,json:async()=>({...catalog(r),stale:true})})}),/not verified/);
});
