import test from 'node:test';
import assert from 'node:assert/strict';
import {start} from '../server/index.js';
import {handle,serve} from '../worker/index.mjs';
import {adapter,limiter} from '../worker/db.mjs';
import {pagesOrigin} from '../server/core/pages-bridge.js';
import {forward} from '../cloudflare/proxy.js';
const ip='192.0.2.10';
const secret='a'.repeat(64);
const url='https://nova-x-api.spacegostchess7.workers.dev';
const request=(path,opts={})=>new Request(url+path,{...opts,headers:{'CF-Connecting-IP':ip,...opts.headers}});
test('Postgres statements preserve transaction order and roll back failed writes',async()=>{
 const trace=[];
 const db=adapter({async query(sql){trace.push(sql);return {rows:[],rowCount:0}}});
 await assert.rejects(db.transaction(async tx=>{await tx.query('SELECT ?, ?',[1,2]);throw Error('abort')}));
 await db.transaction(tx=>tx.query('SELECT 1'));
 assert.deepEqual(trace,['BEGIN','SELECT $1, $2','ROLLBACK','BEGIN','SELECT 1','COMMIT']);
});
test('Rate limiter uses a digest and refuses excess requests',async()=>{
 const run=limiter({query:async(sql,args)=>{assert.match(args[0],/^[a-f0-9]{64}$/);return {rows:[{hits:3}]}}});
 await assert.rejects(run(ip,2,1000),{status:429});
});
test('Worker handles login, bearer session, shared web cookies and sign-out against isolated data',async t=>{
 const app=await start(0);
 t.after(()=>app.close());
 const run=(path,opts)=>handle(request(path,opts),app.db,ip,async()=>{});
 const post=(body,headers={})=>({method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 const details={name:'Runner',email:'runner@example.test',username:'runcheck',phone:'+919100000001',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 const reg=await run('/api/register',post(details));
 assert.equal(reg.status,200);
 const cookie=reg.headers.get('set-cookie').split(';')[0];
 const mobile=await run('/api/mobile/login',post({identifier:details.email,password:details.password}));
 const {token}=await mobile.json();
 assert.ok(token);
 const headers={authorization:'Bearer '+token};
 assert.equal((await (await run('/api/session',{headers})).json()).user.email,details.email);
 const saved=await run('/api/records',post({kind:'lo.goals',data:{title:'Worker test'}},headers));
 assert.equal(saved.status,201);
 assert.ok((await (await run('/api/records',{headers:{cookie}})).json()).some(r=>r.title==='Worker test'));
 process.env.NOVA_PROXY_SECRET=secret;
 const out=await forward({request:new Request(pagesOrigin+'/api/logout',post({},{origin:pagesOrigin,cookie,'CF-Connecting-IP':ip})),env:{NOVA_PROXY_SECRET:secret}},(u,opts)=>run(u.pathname,{...opts,headers:Object.fromEntries(opts.headers),duplex:'half'}));
 assert.equal(out.status,200);
 assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await (await run('/api/session',{headers:{cookie}})).json()).user,null);
 delete process.env.NOVA_PROXY_SECRET;
});
test('Production fails closed before activation, rejects spoofed headers and checks origin',async()=>{
 process.env.NODE_ENV='production';process.env.APP_ORIGIN=pagesOrigin;
 const env={};const deny=async()=>{throw Error('no database expected')};
 assert.equal((await serve(request('/api/session'),env,deny)).status,503);
 assert.equal((await serve(request('/api/session',{headers:{'x-nova-client-ip':ip}}),env,deny)).status,403);
 assert.equal((await serve(request('/api/session',{headers:{Origin:'https://other.example'}}),env,deny)).status,403);
 assert.equal((await serve(request('/test-auth'),env,deny)).status,404);
 assert.equal((await serve(request('/health'),env,(_,fn)=>fn({query:async()=>({})}))).status,200);
});

test('Worker accepts explicit Pages origin only when the deployment configuration is consistent',async()=>{
 const site='https://app.veylqon.example';
 const old={node:process.env.NODE_ENV,app:process.env.APP_ORIGIN,pages:process.env.NOVA_PAGES_ORIGIN,proxy:process.env.NOVA_PROXY_SECRET};
 process.env.NODE_ENV='production';process.env.APP_ORIGIN=site;process.env.NOVA_PAGES_ORIGIN=site;process.env.NOVA_PROXY_SECRET=secret;
 const env={NOVA_PAGES_ORIGIN:site};
 const check=(_,fn)=>fn({query:async()=>({})});
 const deny=()=>assert.fail('unexpected database use');
 try{
   assert.equal((await serve(request('/health'),env,check)).status,200);
   const headers={'x-nova-proxy-secret':secret,'x-nova-client-ip':ip,origin:pagesOrigin};
   assert.equal((await serve(request('/health',{headers}),env,deny)).status,403);
   assert.equal((await serve(request('/health',{headers:{...headers,origin:site}}),env,check)).status,200);
   assert.equal((await serve(request('/health',{headers:{Origin:site}}),env,deny)).status,403);
   assert.equal((await serve(request('/health'),{NOVA_PAGES_ORIGIN:pagesOrigin},deny)).status,503);
   process.env.APP_ORIGIN=pagesOrigin;
   assert.equal((await serve(request('/health'),env,deny)).status,503);
 }finally{
   for(const [k,v] of [['NODE_ENV',old.node],['APP_ORIGIN',old.app],['NOVA_PAGES_ORIGIN',old.pages],['NOVA_PROXY_SECRET',old.proxy]])
     if(v===undefined)delete process.env[k];else process.env[k]=v;
 }
});
