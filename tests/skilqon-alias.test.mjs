import test from 'node:test';
import assert from 'node:assert/strict';
import {forward} from '../cloudflare/proxy.js';
import {trustedPagesRequestOrigin,skilqonPagesOrigin} from '../cloudflare/origins.js';
const site='https://veylqon.pages.dev',api='https://veylqon-api.example',secret='a'.repeat(64);
const env={VEYLQON_PAGES_ORIGIN:site,VEYLQON_API_ORIGIN:api,VEYLQON_PROXY_SECRET:secret};
const call=async(url,opts)=>{assert.equal(url.origin,api);assert.equal(opts.headers.get('x-nova-proxy-secret'),secret);return Response.json({ok:true})};
const req=(origin,path,method='GET',from=origin)=>new Request(origin+path,{method,headers:{'CF-Connecting-IP':'192.0.2.1',...(method==='GET'?{}:{Origin:from})},...(method==='POST'?{body:'{}'}:{})});
test('exact MentorSlate alias allows its own auth and learning APIs, not unrelated APIs',async()=>{
 for(const p of ['/api/session','/api/skilqon/me','/api/learn/records','/health']) assert.equal((await forward({request:req(skilqonPagesOrigin,p),env},call)).status,200);
 assert.equal((await forward({request:req(skilqonPagesOrigin,'/api/login','POST'),env},call)).status,200);
 for(const p of ['/api/admin/metrics','/api/records','/api/health/fitvyn/summary','/api/skilqon']) assert.equal((await forward({request:req(skilqonPagesOrigin,p),env},()=>assert.fail())).status,403);
 assert.equal((await forward({request:req(skilqonPagesOrigin,'/api/login','POST',site),env},()=>assert.fail())).status,403);
 assert.equal((await forward({request:req('https://fake.veylqon.pages.dev','/api/session'),env},()=>assert.fail())).status,403);
 assert(!trustedPagesRequestOrigin(skilqonPagesOrigin,'https://nova-x-ecosystem.pages.dev','/api/session'));
 assert(!trustedPagesRequestOrigin(skilqonPagesOrigin,site,'/api/account/profile'));
});
