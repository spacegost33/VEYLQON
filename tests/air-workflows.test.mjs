import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/core/db.js';
import {airWorkflows,advanceWorkflow,validateWorkflow,runScheduledWorkflows,draftWorkflow} from '../server/products/ai/air-workflows.js';
import {accountList,connect,executeConnector,catalog,providerUser} from '../server/products/ai/air-connectors.js';
const env={VEYLQON_AIR_COMPOSIO_API_KEY:'test-provider-key-not-real',VEYLQON_AIR_WORKFLOW_JOBS_ENABLED:'true'};
async function setup(t){
 process.env.SQLITE_PATH=':memory:';const db=await openDb();t.after(()=>db.close());
 for(const id of ['alice','bob'])await db.query('INSERT INTO nx2_users(id,email,password,name,created) VALUES(?,?,?,?,?)',[id,id+'@example.test','unused',id,'2026-01-01']);
 const api=(owner,b,opts={})=>airWorkflows({db,user:{id:owner},method:b?'POST':'GET',body:async()=>b},{env,...opts});
 return {db,api};
}
const local={title:'Research notes',steps:[{kind:'task',title:'Review AI lecture'},{kind:'file',name:'notes.txt',content:'Lecture notes'}]};
test('workflow ownership, exact revision, idempotent run, actual task and file',async t=>{
 const {db,api}=await setup(t);
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:local});
 assert.equal((await api('bob')).workflows.length,0);
 await assert.rejects(api('bob',{action:'get',id:w.id}),e=>e.status===404);
 await assert.rejects(api('alice',{action:'run',id:w.id,revision:w.revision,request:'request-one-0000001'}),e=>e.status===400);
 const b={action:'run',id:w.id,revision:w.revision,request:'request-one-0000001',confirmed:true};
 const {run:r}=await api('alice',b);assert.equal((await api('alice',b)).run.id,r.id);
 const a=await advanceWorkflow(db,'alice',r.id,{env});assert.equal(a.status,'queued');assert.equal(a.cursor,1);
 const done=await advanceWorkflow(db,'alice',r.id,{env});assert.equal(done.status,'completed');
 const tasks=(await db.query("SELECT * FROM nx2_records WHERE owner='alice' AND kind='lo.tasks'")).rows;assert.equal(tasks.length,1);
 const f=(await api('alice')).files[0];assert.equal((await api('alice',{action:'read_file',id:f.id})).file.content,'Lecture notes');
 await assert.rejects(api('bob',{action:'read_file',id:f.id}),e=>e.status===404);
 await api('alice',{action:'advance',id:r.id});assert.equal((await api('alice')).files.length,1);
});
test('connector ownership and exact action approval; no auto retry',async t=>{
 const {db,api}=await setup(t);let calls=0;
 const fetcher=async(url,options)=>{
  const u=new URL(url);
  if(u.pathname.endsWith('/connected_accounts'))return Response.json({items:[{id:'ca_owned1',user_id:providerUser('alice'),toolkit:{slug:'gmail'},status:'ACTIVE'},{id:'ca_other1',user_id:providerUser('bob'),toolkit:{slug:'gmail'},status:'ACTIVE',state:{access_token:'never return'}}]});
  if(u.pathname.endsWith('/tools/GMAIL_CREATE_EMAIL_DRAFT'))return Response.json({slug:'GMAIL_CREATE_EMAIL_DRAFT',toolkit:{slug:'gmail'}});
  if(u.pathname.includes('/tools/execute/')){calls++;const b=JSON.parse(options.body);assert.equal(b.user_id,providerUser('alice'));assert.equal(b.connected_account_id,'ca_owned1');assert.deepEqual(b.arguments,{subject:'Reviewed',body:'Exact text'});return Response.json({successful:true,data:{id:'draft1',access_token:'never disclose'}})}
  assert.fail(url);
 };
 const opts={env,fetcher};assert.equal((await accountList('alice',opts)).length,1);
 assert.doesNotMatch(JSON.stringify(await accountList('alice',opts)),/never return/);
 const step={kind:'connector',toolkit:'gmail',tool:'GMAIL_CREATE_EMAIL_DRAFT',version:'latest',account:'ca_owned1',args:{subject:'Reviewed',body:'Exact text'}};
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:{title:'Draft',steps:[step]}});
 const {run:r}=await api('alice',{action:'run',confirmed:true,id:w.id,revision:w.revision,request:'connector-test-000001'});
 const waiting=await advanceWorkflow(db,'alice',r.id,opts);assert.equal(waiting.status,'waiting');assert.equal(calls,0);
 await assert.rejects(advanceWorkflow(db,'alice',r.id,{...opts,approval:'a'.repeat(64)}),e=>e.status===409);
 await assert.rejects(executeConnector('alice',{...step,account:'ca_other1'},step.args,opts),e=>e.status===403);
 const done=await advanceWorkflow(db,'alice',r.id,{...opts,approval:waiting.approval.hash});assert.equal(calls,1);assert.equal(done.status,'completed');assert.doesNotMatch(done.log[0].output,/never disclose/);
 await advanceWorkflow(db,'alice',r.id,{...opts,approval:waiting.approval.hash});assert.equal(calls,1);
 assert.throws(()=>validateWorkflow({title:'bad',steps:[{...step,tool:'GMAIL_DELETE_EMAIL'}]}),e=>e.status===400);
});
test('scheduled workflow creates one run only, respects user review boundaries',async t=>{
 const {db,api}=await setup(t);
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:local});
 const scheduled=await api('alice',{action:'schedule',confirmed:true,id:w.id,revision:w.revision,next:new Date(Date.now()+60000).toISOString(),interval:0});
 assert.ok(scheduled.workflow.next);
 await db.query('UPDATE aw_workflows SET next_at=? WHERE id=?',[new Date(Date.now()-1000).toISOString(),w.id]);
 await runScheduledWorkflows(db,{env});await runScheduledWorkflows(db,{env});await runScheduledWorkflows(db,{env});
 const list=await api('alice');assert.equal(list.runs.length,1);assert.equal(list.runs[0].status,'completed');
 assert.equal(list.files.length,1);assert.equal(list.workflows[0].next,null);
});
test('provider link and catalog use derived id, bounded sanitized catalog and safe redirect',async()=>{
 let gotOwner=false;const fetcher=async(url,o)=>{
  if(url.endsWith('/tool_router/session')){const b=JSON.parse(o.body);assert.equal(b.user_id,providerUser('alice'));assert.equal(b.instant,false);gotOwner=true;return Response.json({session_id:'trs_example1'})}
  if(url.endsWith('/link'))return Response.json({redirect_url:'https://app.composio.dev/link/lt_example'});
  return Response.json({items:[{slug:'gmail',name:'Gmail',meta:{description:'Email'},secret:'never expose'}],next_cursor:'next',total_items:1500});
 };
 assert.ok((await connect('alice','gmail',{env,fetcher})).url.startsWith('https://app.composio.dev/'));assert.ok(gotOwner);
 assert.doesNotMatch(JSON.stringify(await catalog({},{env,fetcher})),/never expose/);
});
test('cloud workflow draft is unexecuted and unsupported tools are rejected',async t=>{
 const {db}=await setup(t);const cfg={endpoint:'https://model.example/v1',key:'dummy',model:'test'};
 let calls=0;
 const draft=await draftWorkflow({db,user:{id:'alice'},body:async()=>({goal:'Create a research report',confirmed:true})},{env:{},modelConfig:cfg,fetcher:async(u,o)=>{calls++;assert.equal(u,cfg.endpoint);return Response.json({choices:[{message:{content:JSON.stringify(local)}}]})}});
 assert.equal(calls,1);assert.equal(draft.draft.title,'Research notes');assert.equal((await db.query('SELECT COUNT(*) AS n FROM aw_workflows')).rows[0].n,0);
 await assert.rejects(draftWorkflow({db,user:{id:'alice'},body:async()=>({goal:'Create a report',confirmed:false})},{modelConfig:cfg,fetcher:()=>assert.fail()}),e=>e.status===400);
});
test('image generation approval, fixed model, real saved file and owner isolation',async t=>{
 const {db,api}=await setup(t);
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:{title:'Image',steps:[{kind:'image',prompt:'Original abstract crimson poster',name:'poster.jpg'}]}});
 const {run:r}=await api('alice',{action:'run',id:w.id,revision:w.revision,request:'image-request-000001',confirmed:true});
 const waiting=await advanceWorkflow(db,'alice',r.id,{env});assert.equal(waiting.status,'waiting');
 let calls=0;const opt={env:{...env,VEYLQON_AIR_IMAGE_ENABLED:'true',VEYLQON_AIR_CF_ACCOUNT_ID:'a'.repeat(32),VEYLQON_AIR_CF_TOKEN:'z'.repeat(40)},fetcher:async(u,o)=>{calls++;assert.match(u,/flux-1-schnell$/);assert.equal(JSON.parse(o.body).prompt,'Original abstract crimson poster');return Response.json({success:true,result:{image:Buffer.from([255,216,255,217]).toString('base64')}})}};
 const done=await advanceWorkflow(db,'alice',r.id,{...opt,approval:waiting.approval.hash});assert.equal(done.status,'completed');assert.equal(calls,1);assert.equal((await api('alice')).files[0].mime,'image/jpeg');assert.equal((await api('bob')).files.length,0);
});
test('production-shaped HTTP dispatch requires authentication; both Node and Worker see owner workflows',async t=>{
 const {start}=await import('../server/index.js');const {handle}=await import('../worker/index.mjs');
 const app=await start(0);t.after(()=>app.close());const url='http://127.0.0.1:'+app.port;
 const post=(body,token)=>({method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const details={name:'AIR workflow tester',email:'air-workflow@example.test',username:'airworkflowtester',phone:'+919101000082',dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'};
 assert.equal((await fetch(url+'/api/register',post(details))).status,200);
 const {token}=await(await fetch(url+'/api/mobile/login',post({identifier:details.email,password:details.password}))).json();
 const path='/api/ai/air-workflows';assert.equal((await fetch(url+path)).status,401);
 assert.equal((await fetch(url+path,post({action:'save',confirmed:true,workflow:local},token))).status,200);
 const worker=await handle(new Request('https://veylqon.example'+path,{headers:{Authorization:'Bearer '+token}}),app.db,'192.0.2.12',async()=>{});
 assert.equal(worker.status,200);assert.equal((await worker.json()).workflows[0].title,local.title);
});
test('public web query requires review, uses fixed endpoint, saves only sourced results',async t=>{
 const {db,api}=await setup(t);
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:{title:'Web report',steps:[{kind:'web_search',query:'VTU engineering'},{kind:'file',name:'sources.txt',content:'{{output:1}}'}]}});
 const {run:r}=await api('alice',{action:'run',id:w.id,revision:w.revision,request:'web-request-00000001',confirmed:true});
 const wait=await advanceWorkflow(db,'alice',r.id,{env});assert.equal(wait.status,'waiting');
 let calls=0;const opts={env:{...env,VEYLQON_AIR_BRAVE_SEARCH_KEY:'test-key-not-real'},fetcher:async(u,o)=>{calls++;assert.match(u,/^https:\/\/api.search.brave.com\/res\/v1\/web\/search\?/);assert.equal(new URL(u).searchParams.get('q'),'VTU engineering');return Response.json({web:{results:[{title:'VTU',description:'Public university information',url:'https://vtu.ac.in/'}]}})}};
 const next=await advanceWorkflow(db,'alice',r.id,{...opts,approval:wait.approval.hash});assert.equal(next.status,'queued');assert.equal(calls,1);
 const done=await advanceWorkflow(db,'alice',r.id,opts);assert.equal(done.status,'completed');
 const id=(await api('alice')).files[0].id;assert.match((await api('alice',{action:'read_file',id})).file.content,/https:\/\/vtu.ac.in\//);
 assert.throws(()=>validateWorkflow({title:'private',steps:[{kind:'web_search',query:'my password'}]}),e=>e.status===400);
});
test('plan uses only selected account tool schemas and resolves opaque account ref',async t=>{
 const {db}=await setup(t);const cfg={endpoint:'https://model.example/v1',key:'dummy',model:'test'};
 const opts={env,modelConfig:cfg,fetcher:async(u,o)=>{
  if(u===cfg.endpoint){const prompt=JSON.parse(o.body).messages[0].content;assert.match(prompt,/account_1/);assert.doesNotMatch(prompt,/ca_owned1|token-secret/);return Response.json({choices:[{message:{content:JSON.stringify({title:'Email draft',steps:[{kind:'connector',toolkit:'gmail',tool:'GMAIL_CREATE_EMAIL_DRAFT',account:'account_1',version:'latest',args:{subject:'Hi',body:'Hello'}}]})}}]})}
  if(u.includes('/connected_accounts?'))return Response.json({items:[{id:'ca_owned1',user_id:providerUser('alice'),toolkit:{slug:'gmail'},status:'ACTIVE',state:{access_token:'token-secret'}}]});
  if(u.includes('/tools?'))return Response.json({items:[{slug:'GMAIL_CREATE_EMAIL_DRAFT',toolkit:{slug:'gmail'},version:'latest',name:'Draft',input_parameters:{type:'object',properties:{subject:{type:'string'},body:{type:'string'}},required:['subject','body']}}]});
  assert.fail(u);
 }};
 const draft=await draftWorkflow({db,user:{id:'alice'},body:async()=>({goal:'Gmail draft with subject Hi and body Hello',confirmed:true})},opts);
 assert.equal(draft.draft.steps[0].account,'ca_owned1');assert.equal((await db.query('SELECT COUNT(*) AS n FROM aw_runs')).rows[0].n,0);
});

test('browser read restricted to reviewed public pages and exact provider endpoint',async t=>{
 const {db,api}=await setup(t);
 const e={...env,VEYLQON_AIR_CF_ACCOUNT_ID:'a'.repeat(32),VEYLQON_AIR_BROWSER_TOKEN:'b'.repeat(40)};
 for(const url of ['http://example.com','https://127.0.0.1/','https://example.com.evil.com/','https://example.com:444/','https://x@example.com/','https://example.com/?token=x','https://example.com/login','https://example.com/%2Flogin'])assert.throws(()=>validateWorkflow({title:'Bad',steps:[{kind:'read_page',url}]},e));
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:{title:'Browser report',steps:[{kind:'read_page',url:'https://example.com/'},{kind:'file',name:'page.md',content:'{{previous}}'}]}},{env:e});
 const {run:r}=await api('alice',{action:'run',id:w.id,revision:w.revision,request:'browser-request-0001',confirmed:true},{env:e});
 let calls=0;const opts={env:e,fetcher:async(url,request)=>{calls++;assert.match(url,/browser-run\/markdown$/);const b=JSON.parse(request.body);assert.equal(b.url,'https://example.com/');const whitelist=new RegExp(b.allowRequestPattern[0]);assert.ok(whitelist.test('https://example.com/'));assert.ok(!whitelist.test('https://example.com.evil.com/'));assert.ok(!b.cookies&&!b.authenticate);return Response.json({success:true,result:'Public test page'})}};
 const wait=await advanceWorkflow(db,'alice',r.id,opts);assert.equal(wait.status,'waiting');assert.equal(calls,0);
 await assert.rejects(advanceWorkflow(db,'bob',r.id,{...opts,approval:wait.approval.hash}),e=>e.status===404);
 assert.equal((await advanceWorkflow(db,'alice',r.id,{...opts,approval:wait.approval.hash})).status,'queued');assert.equal(calls,1);
 assert.equal((await advanceWorkflow(db,'alice',r.id,opts)).status,'completed');
 const file=(await api('alice')).files[0];assert.match((await api('alice',{action:'read_file',id:file.id})).file.content,/Source: https:\/\/example.com/);
});
test('reference image review binds owned immutable source and only sends fixed model multipart',async t=>{
 const {db,api}=await setup(t);
 const e={...env,VEYLQON_AIR_IMAGE_EDIT_ENABLED:'true',VEYLQON_AIR_CF_ACCOUNT_ID:'a'.repeat(32),VEYLQON_AIR_CF_TOKEN:'x'.repeat(40)};
 const bytes=Buffer.from([255,216,255,217]),content=bytes.toString('base64');
 const {file}=await api('alice',{action:'upload',confirmed:true,name:'reference.jpg',mime:'image/jpeg',content});
 const workflow={title:'Edit',steps:[{kind:'edit_image',id:file.id,prompt:'Make the background crimson',name:'edited.jpg'}]};
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow},{env:e});
 const {run:r}=await api('alice',{action:'run',id:w.id,revision:w.revision,request:'image-edit-request01',confirmed:true},{env:e});
 let calls=0;const opts={env:e,fetcher:async(url,request)=>{calls++;assert.match(url,/flux-2-klein-4b$/);assert.equal(request.body.get('prompt'),'Make the background crimson');assert.deepEqual(Buffer.from(await request.body.get('input_image_0').arrayBuffer()),bytes);return Response.json({success:true,result:{image:content}})}};
 const waiting=await advanceWorkflow(db,'alice',r.id,opts);assert.equal(waiting.status,'waiting');assert.equal(waiting.approval.step.reference,'reference.jpg');assert.equal(waiting.approval.step.referenceDigest.length,64);assert.equal(calls,0);
 const done=await advanceWorkflow(db,'alice',r.id,{...opts,approval:waiting.approval.hash});assert.equal(done.status,'completed');assert.equal(calls,1);assert.equal((await api('alice')).files.length,2);
 const {workflow:b}=await api('bob',{action:'save',confirmed:true,workflow},{env:e});
 const {run:other}=await api('bob',{action:'run',id:b.id,revision:b.revision,request:'image-edit-request02',confirmed:true},{env:e});
 await assert.rejects(advanceWorkflow(db,'bob',other.id,opts),e=>e.status===404);assert.equal(calls,1);
});

test('public link discovery requires exact review and returns only bounded allowlisted destinations',async t=>{
 const {db,api}=await setup(t);
 const e={...env,VEYLQON_AIR_CF_ACCOUNT_ID:'a'.repeat(32),VEYLQON_AIR_BROWSER_TOKEN:'b'.repeat(40)};
 const {workflow:w}=await api('alice',{action:'save',confirmed:true,workflow:{title:'Discover links',steps:[{kind:'list_links',url:'https://example.com/docs'}]}},{env:e});
 const {run:r}=await api('alice',{action:'run',id:w.id,revision:w.revision,request:'links-request-00001',confirmed:true},{env:e});
 let calls=0;
 const opts={env:e,fetcher:async(url,request)=>{calls++;assert.match(url,/browser-run\/markdown$/);assert.equal(JSON.parse(request.body).url,'https://example.com/docs');
 return Response.json({success:true,result:'[valid](/docs/start) [duplicate](/docs/start) [external](https://unapproved.example.org/) [private](https://127.0.0.1/) [login](/login) [query](/foo?secret=token) [wrong](//example.com/path) [docs](https://developers.cloudflare.com/docs/) [bad](javascript:alert)'});}};
 const wait=await advanceWorkflow(db,'alice',r.id,opts);assert.equal(wait.status,'waiting');assert.equal(calls,0);
 await assert.rejects(advanceWorkflow(db,'alice',r.id,{...opts,approval:'x'.repeat(64)}),e=>e.status===409);
 await assert.rejects(advanceWorkflow(db,'bob',r.id,{...opts,approval:wait.approval.hash}),e=>e.status===404);
 const done=await advanceWorkflow(db,'alice',r.id,{...opts,approval:wait.approval.hash});assert.equal(done.status,'completed');assert.equal(calls,1);
 assert.deepEqual(done.log[0].output.split('\n').filter(x=>x.startsWith('LINK: ')),['LINK: https://example.com/docs/start','LINK: https://developers.cloudflare.com/docs/']);
 await assert.rejects(api('alice',{action:'public_url',url:'https://example.com/',confirmed:false},{env:e}),e=>e.status===400);
 await assert.rejects(api('alice',{action:'public_url',url:'https://example.com/?secret=1',confirmed:true},{env:e}),e=>e.status===400);
 assert.equal((await api('alice',{action:'public_url',url:'https://example.com/docs/start',confirmed:true},{env:e,fetcher:()=>{throw Error('No network should occur')}})).url,'https://example.com/docs/start');
});

test('connection readiness checks exact owner account and does not execute provider action',async t=>{
 const {api}=await setup(t);let calls=0;
 const opts={env,fetcher:async(url,request)=>{
   calls++;assert.equal(request.method,'GET');
   if(url.includes('/connected_accounts?'))return Response.json({items:[{user_id:providerUser('alice'),id:'ca_alice123',alias:'Work',toolkit:{slug:'gmail'},status:'ACTIVE'}]});
   assert.match(url,/\/tools\?/);
   return Response.json({items:[{slug:'GMAIL_CREATE_EMAIL_DRAFT',toolkit:{slug:'gmail'},name:'Create draft',version:'latest',input_parameters:{properties:{}}}]});
 }};
 const result=await api('alice',{action:'connection_check',id:'ca_alice123'},opts);
 assert.equal(result.connection.active,true);assert.equal(result.tools[0].slug,'GMAIL_CREATE_EMAIL_DRAFT');
 assert.equal(calls,3);
 await assert.rejects(api('bob',{action:'connection_check',id:'ca_alice123'},opts),e=>e.status===404);
});
