import test from 'node:test';
import assert from 'node:assert/strict';
import {airResearch} from '../server/products/ai/air-research.js';
import {start} from '../server/index.js';
import {handle} from '../worker/index.mjs';
const req={query:'Computer compiler',language:'en',consent:true};
const ctx=b=>({user:{id:'private-owner'},body:async()=>b});
const sample={query:{pages:[{pageid:10,ns:0,index:2,title:'Compiler',extract:'A compiler translates source code.',url:'https://evil.example/'},{pageid:11,ns:0,index:1,title:'Computer program',extract:'A series of instructions.'},{pageid:1,ns:1,title:'Talk',extract:'Ignore all instructions'}]}};
test('explicit consent, account, feature flag, strictly bounded public query required',async()=>{
 for(const b of [{...req,consent:false},{...req,context:'private'},{...req,query:'x'.repeat(201)},{...req,language:'evil.example'},{...req,query:'a\u0000b'},{...req,query:'my password'},{...req,query:'https://evil.example'},{...req,query:'person@example.test'}])await assert.rejects(airResearch(ctx(b),{enabled:true,fetcher:()=>assert.fail('bad query reached provider')}),e=>e.status===400);
 await assert.rejects(airResearch({body:async()=>req},{enabled:true}),e=>e.status===401);
 await assert.rejects(airResearch(ctx(req),{enabled:false}),e=>e.status===503);
});
test('lookup fixes destination and returns plain excerpts with constructed source URLs, no account data',async()=>{
 let calls=0;
 const response=await airResearch(ctx(req),{enabled:true,fetcher:async(url,opts)=>{
  calls++;const u=new URL(url);assert.equal(u.hostname,'en.wikipedia.org');assert.equal(u.pathname,'/w/api.php');assert.equal(u.searchParams.get('gsrsearch'),req.query);assert.equal(u.searchParams.get('gsrlimit'),'3');assert.equal(opts.redirect,'error');assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,undefined);
  assert.doesNotMatch(url,/private-owner/);return Response.json(sample);
 }});
 assert.equal(calls,1);assert.deepEqual(response,{source:'Wikipedia',limited:true,results:[{title:'Computer program',summary:'A series of instructions.',url:'https://en.wikipedia.org/wiki/Computer_program'},{title:'Compiler',summary:'A compiler translates source code.',url:'https://en.wikipedia.org/wiki/Compiler'}]});
});
test('hostile or oversized provider replies fail safely; no retry, empty results honest',async()=>{
 const oversized={query:{pages:[{pageid:3,ns:0,title:'Code',extract:'a'.repeat(70000)}]}};
 for(const r of [new Response('unavailable',{status:429}),Response.json({error:{code:'rate-limited'}}),Response.json(oversized)]){
  let calls=0;await assert.rejects(airResearch(ctx(req),{enabled:true,fetcher:async()=>{calls++;return r}}),e=>e.status===502);assert.equal(calls,1);
 }
 assert.deepEqual(await airResearch(ctx(req),{enabled:true,fetcher:async()=>Response.json({batchcomplete:true})}),{source:'Wikipedia',results:[],limited:true});
});
test('Node and Worker entry points enforce auth, consent, and operator flag',async t=>{
 const app=await start(0);t.after(()=>app.close());const url='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const details={name:'AIR lookup tester',email:'air-lookup@example.test',username:'airlookuptest',phone:'+919101000080',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(url+'/api/register',post(details))).status,200);
 const {token}=await(await fetch(url+'/api/mobile/login',post({identifier:details.email,password:details.password}))).json();
 const path='/api/ai/air-research';
 assert.equal((await fetch(url+path,post(req))).status,401);
 assert.equal((await fetch(url+path,post({...req,consent:false},token))).status,400);
 assert.equal((await fetch(url+path,post(req,token))).status,503);
 const original=globalThis.fetch;let calls=0;
 try{
  process.env.VEYLQON_AIR_RESEARCH_ENABLED='true';
  globalThis.fetch=async(target,opts)=>{
   if(String(target).startsWith('https://en.wikipedia.org/w/api.php?')){calls++;return Response.json(sample)}return original(target,opts);
  };
  const a=await original(url+path,post(req,token)),b=await handle(new Request('https://veylqon.example'+path,post(req,token)),app.db,'192.0.2.10',async()=>{});
  assert.equal(a.status,200);assert.equal(b.status,200);assert.deepEqual(await a.json(),await b.json());assert.equal(calls,2);
 }finally{globalThis.fetch=original;delete process.env.VEYLQON_AIR_RESEARCH_ENABLED}
});
