import test from 'node:test';
import assert from 'node:assert/strict';
import {deploymentSetting,bridgeOrigins} from '../cloudflare/origins.js';
import {forward} from '../cloudflare/proxy.js';
import {serve} from '../worker/index.mjs';
const site='https://veylqon.pages.dev';
const api='https://veylqon-api.example';
const secret='a'.repeat(64);
const ip='192.0.2.10';
const config={VEYLQON_PAGES_ORIGIN:site,VEYLQON_API_ORIGIN:api,VEYLQON_PROXY_SECRET:secret};
test('new names work, old names remain supported, duplicate values must agree',()=>{
 assert.equal(deploymentSetting({},'JOBS','off'),'off');
 assert.equal(deploymentSetting({NOVA_API_ENABLED:'true'},'API_ENABLED'),'true');
 assert.equal(deploymentSetting({VEYLQON_API_ENABLED:'true'},'API_ENABLED'),'true');
 assert.equal(deploymentSetting({VEYLQON_API_ENABLED:'true',NOVA_API_ENABLED:'false'},'API_ENABLED'),null);
 assert.deepEqual(bridgeOrigins(config),{site,api});
 assert.deepEqual(bridgeOrigins({...config,NOVA_PAGES_ORIGIN:site}),{site,api});
 assert.equal(bridgeOrigins({...config,NOVA_PAGES_ORIGIN:'https://old.example'}),null);
 assert.equal(bridgeOrigins({...config,VEYLQON_API_ORIGIN:''}),null);
});
test('Pages accepts branded aliases and rejects conflicts and foreign origins',async()=>{
 const req=new Request(site+'/api/session',{headers:{'CF-Connecting-IP':ip}});
 assert.equal((await forward({request:req,env:config},async(url,opts)=>{
   assert.equal(url.origin,api);assert.equal(opts.headers.get('X-Nova-Proxy-Secret'),secret);
   return Response.json({ok:true});
 })).status,200);
 const deny=()=>assert.fail('unexpected upstream request');
 assert.equal((await forward({request:req,env:{...config,NOVA_PROXY_SECRET:'b'.repeat(64)}},deny)).status,503);
 assert.equal((await forward({request:req,env:{...config,NOVA_PAGES_ORIGIN:'https://evil.example'}},deny)).status,503);
 assert.equal((await forward({request:new Request('https://old.example/api/session'),env:config},deny)).status,403);
});
test('Worker branded configuration respects activation, origin and secret checks',async()=>{
 const settings={NODE_ENV:'production',APP_ORIGIN:site,VEYLQON_PAGES_ORIGIN:site,VEYLQON_PROXY_SECRET:secret,GMAIL_SENDER:'sender@example.test',GMAIL_CLIENT_ID:'test',GMAIL_CLIENT_SECRET:'test',GMAIL_REFRESH_TOKEN:'test'};
 const saved=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));
 Object.assign(process.env,settings);
 const env={VEYLQON_PAGES_ORIGIN:site,VEYLQON_API_ENABLED:'true'};
 const req=(path,headers={})=>new Request(api+path,{headers:{'CF-Connecting-IP':ip,...headers}});
 const open=(_,fn)=>fn({query:async()=>({rows:[]})});
 const deny=()=>assert.fail('unexpected database call');
 try{
  assert.equal((await serve(req('/ready'),env,open)).status,200);
  const headers={'X-Nova-Proxy-Secret':secret,'X-Nova-Client-IP':ip,Origin:site};
  assert.equal((await serve(req('/health',headers),env,open)).status,200);
  assert.equal((await serve(req('/health',{...headers,Origin:'https://evil.example'}),env,deny)).status,403);
  assert.equal((await serve(req('/health'),{...env,NOVA_PAGES_ORIGIN:'https://evil.example'},deny)).status,503);
  assert.equal((await serve(req('/api/session'),{...env,NOVA_API_ENABLED:'false'},deny)).status,503);
 }finally{
  for(const [k,v] of Object.entries(saved)) if(v===undefined)delete process.env[k];else process.env[k]=v;
 }
});
