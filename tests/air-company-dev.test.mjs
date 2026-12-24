import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {chmodSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const CLI=fileURLToPath(new URL('../scripts/air-company-dev.mjs',import.meta.url));
const root=fileURLToPath(new URL('../',import.meta.url));
const selected='apps/air-mobile/src/air-natural.mjs';
const other='apps/air-mobile/src/agent-tools.mjs';
const owner='spacegost33',repository='spacegost33/VEYLQON';
const feature='Recognize a new natural request, then run existing regression checks.';
const fixedPaths=[
 'package.json','apps/air-mobile/package.json','apps/health-mobile/package.json',
 ...['air-natural','standalone','phone-controls'].map(n=>'apps/air-mobile/tests/'+n+'.test.mjs'),
 selected,other,'apps/air-mobile/src/standalone-model.mjs','apps/air-mobile/src/phone-controls.mjs',
 ...['air-model.mjs','air-model-data.mjs','air-features.mjs','air-core.mjs','air-language.mjs','air-conversation.mjs','air-intent-guard.js','health-air-activity.mjs'].map(n=>'apps/health-mobile/src/'+n)
];
function git(cwd,args){
 const res=spawnSync('git',args,{cwd,encoding:'utf8'});
 assert.equal(res.status,0,res.stderr);return res.stdout.trim();
}
function mockProvider(answer){return {done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(answer)}}}
function normalProposal(source){
 // A genuine small language improvement without changing existing permission logic.
 const content=source[selected].replace("if(/^record marun$/.test(v))","if(/^(?:record marun|record myrunn)$/.test(v))");
 assert.notEqual(content,source[selected]);
 return {summary:'Handle another ambiguous ASR spelling with clarification.',changes:[{path:selected,content}]};
}
async function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'air-company-cli-test-')),cwd=join(dir,'repo'),home=join(dir,'home'),bin=join(dir,'bin');
 for(const p of [cwd,home,bin])mkdirSync(p,{mode:0o700});
 for(const path of fixedPaths){
  const dest=join(cwd,path);mkdirSync(dirname(dest),{recursive:true});
  cpSync(join(root,path),dest);
 }
 git(cwd,['init','-b','main','--quiet']);
 git(cwd,['add','.']);
 git(cwd,['-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-qm','Baseline']);
 git(cwd,['remote','add','origin','https://github.com/'+repository+'.git']);
 const base=git(cwd,['rev-parse','HEAD']);
 // The production CLI still executes its real gh command and strict auth gates.
 // This executable and HTTP provider are test-only, simulating owner responses
 // without reading any actual GitHub account or credential.
 const fake=join(bin,'gh');
 writeFileSync(fake,`#!${process.execPath}
const args=process.argv.slice(2);
if(args[0]!=='api'||args[1]!=='--hostname'||args[2]!=='github.com'||args.length!==4)process.exit(90);
const e=process.env;
const who=e.AIR_FIXTURE_LOGIN||'${owner}';
let result;
if(args[3]==='user')result={login:who};
else if(args[3]==='repos/${repository}')result={full_name:'${repository}',owner:{login:'${owner}'},permissions:{admin:e.AIR_FIXTURE_ADMIN!=='0'},default_branch:'main'};
else if(args[3]==='repos/${repository}/git/ref/heads/main')result={ref:'refs/heads/main',object:{type:'commit',sha:e.AIR_FIXTURE_BASE}};
else process.exit(91);
console.log(JSON.stringify(result));\n`,{mode:0o700});
 const secret='fixture secret must not reach model';
 const source=Object.fromEntries([selected,other].map(path=>[path,readFileSync(join(cwd,path),'utf8')]));
 const requests=[];
 let responder=()=>mockProvider(normalProposal(source));
 const server=createServer(async(req,res)=>{
  let raw='';for await(const data of req)raw+=data.toString();
  requests.push({method:req.method,url:req.url,headers:req.headers,raw,body:JSON.parse(raw)});
  const answer=responder(requests.at(-1));
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(answer));
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true})});
 function command(args,env={}){
  return new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[CLI,...args],{cwd,env:{...process.env,HOME:home,PATH:bin+':'+process.env.PATH,AIR_FIXTURE_BASE:base,VEYLQON_AIR_DEV_OLLAMA_PORT:String(server.address().port),VEYLQON_AIR_DEV_LLAMA_PORT:String(server.address().port),VEYLQON_AIR_LLAMA_API_KEY:'',GH_TOKEN:secret,VEYLQON_AIR_API_KEY:secret,...env},stdio:['ignore','pipe','pipe']});
   let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
   child.on('error',reject);child.on('close',code=>resolve({code,out,err}));
  });
 }
 const propose=['propose','--model','qwen2.5-coder:7b','--file',selected,'--request',feature,'--send-selected-source'];
 const proposalRoot=join(home,'.veylqon-air-dev','proposals');
 return {dir,cwd,home,base,source,requests,setResponder:x=>{responder=x},command,propose,proposalRoot,secret};
}
function unchanged(f){assert.equal(git(f.cwd,['status','--porcelain']),'');assert.equal(readFileSync(join(f.cwd,selected),'utf8'),f.source[selected]);}
function idOf(r){assert.equal(r.code,0,r.err);return /VEYLQON AIR company proposal ([\da-f]{64})/.exec(r.out)?.[1]}
function failed(r,regex){assert.notEqual(r.code,0);assert.match(r.err,regex)}

test('company developer CLI proposes canonical private patch, confirms owner, and never mutates checkout',async t=>{
 const f=await fixture(t);
 const r=await f.command(f.propose),id=idOf(r);
 assert.match(id,/^[\da-f]{64}$/);
 assert.equal(f.requests.length,1);
 const req=f.requests[0];
 assert.equal(req.url,'/api/chat');assert.equal(req.method,'POST');
 assert.equal(req.body.model,'qwen2.5-coder:7b');
 assert.equal(req.body.stream,false);
 assert.equal(req.body.format,'json');
 assert.equal(req.headers.authorization,undefined);
 const sent=JSON.parse(req.body.messages[1].content);
 assert.deepEqual(Object.keys(sent.selectedSource),[selected]);
 assert.equal(sent.selectedSource[selected],f.source[selected]);
 assert.equal(sent.featureRequest,feature);
 assert.doesNotMatch(req.raw,new RegExp(f.secret));
 const dir=join(f.proposalRoot,id),patch=join(dir,'candidate.patch');
 assert.match(readFileSync(patch,'utf8'),/diff --git a\/apps\/air-mobile\/src\/air-natural\.mjs b\/apps\/air-mobile\/src\/air-natural\.mjs/);
 assert.match(readFileSync(patch,'utf8'),/\+.*record myrunn/);
 assert.equal(statSync(dir).mode&0o777,0o700);
 assert.equal(statSync(patch).mode&0o777,0o600);
 assert.equal(git(f.cwd,['apply','--check','--whitespace=error',patch]),'');
 const reviewed=await f.command(['review',id]);
 assert.equal(reviewed.code,0,reviewed.err);
 assert.match(reviewed.out,/record myrunn/);
 assert.match(reviewed.out,/Changed files: apps\/air-mobile\/src\/air-natural\.mjs/);
 assert.match(reviewed.out,/Patch SHA-256: [0-9a-f]{64}/);
 assert.match(reviewed.out,/Focused test status: not run/);
 assert.match(reviewed.out,/Export status: not exported/);
 failed(await f.command(['test',id]),/Explicit approval/);
 failed(await f.command(['test',id,'--approve','a'.repeat(64)]),/Explicit approval/);
 failed(await f.command(['export',id,'--approve',id]),/successful focused test receipt/);
 assert.equal(existsSync(join(dir,'approved.patch')),false);
 assert.equal(existsSync(join(dir,'test-receipt.json')),false);
 unchanged(f);
});
test('company developer refuses invalid owner, origin, permissions, stale base and absent consent before model call',async t=>{
 const f=await fixture(t);
 failed(await f.command(f.propose,{AIR_FIXTURE_LOGIN:'some-user'}),/repository owner/);
 failed(await f.command(f.propose,{AIR_FIXTURE_ADMIN:'0'}),/repository owner/);
 failed(await f.command(f.propose,{AIR_FIXTURE_BASE:'0'.repeat(40)}),/current remote main/);
 failed(await f.command(f.propose.slice(0,-1)),/Explicit consent/);
 failed(await f.command(f.propose.map(x=>x===selected?'scripts/air-company-dev.mjs':x)),/exact paths/);
 failed(await f.command(f.propose.map(x=>x===selected?'../../.env':x)),/exact paths/);
 failed(await f.command(f.propose.map(x=>x==='qwen2.5-coder:7b'?'qwen-cloud:cloud':x)),/local model/);
 git(f.cwd,['remote','set-url','origin','https://github.com/example/VEYLQON.git']);
 failed(await f.command(f.propose),/original VEYLQON/);
 git(f.cwd,['remote','set-url','origin','https://github.com/'+repository+'.git']);
 writeFileSync(join(f.cwd,'untracked'),f.secret);
 failed(await f.command(f.propose),/clean checkout/);
 rmSync(join(f.cwd,'untracked'));
 assert.equal(f.requests.length,0);
 assert.equal(existsSync(f.proposalRoot),false);
 unchanged(f);
});
test('model output cannot select authority files, alter path arity, supply commands or escape the response budget',async t=>{
 const f=await fixture(t);
 const scenarios=[
  {summary:'bad',changes:[{path:'../.env',content:'bad\n'}]},
  {summary:'bad',changes:[{path:other,content:'bad\n'}]},
  {summary:'bad',changes:[{path:selected,content:'one\n'},{path:selected,content:'two\n'}]},
  {summary:'bad',changes:[{path:selected,content:'one\n',mode:'100755'}]},
  {summary:'bad',changes:[{path:selected,content:'one\n'}],command:'git push'},
  {summary:'bad',changes:[{path:selected,content:f.source[selected]}]},
  {summary:'bad',changes:[{path:selected,content:'a'.repeat(20000)+'\n'}]},
  {summary:'bad',changes:[{path:selected,content:'\u001b[31m\n'}]},
  {summary:'bad',changes:[{path:selected,content:'\ud800\n'}]},
  {summary:'bad',changes:[]}
 ];
 for(const scenario of scenarios){
  f.setResponder(()=>mockProvider(scenario));
  const r=await f.command(f.propose);
  assert.notEqual(r.code,0,JSON.stringify(scenario).slice(0,90));
  assert.doesNotMatch(r.out,/Draft stored/);
 }
 f.setResponder(()=>({done:false,message:{content:'{}'}}));
 failed(await f.command(f.propose),/complete JSON/);
 f.setResponder(()=>({done:true,done_reason:'length',message:{content:JSON.stringify(normalProposal(f.source))}}));
 failed(await f.command(f.propose),/complete JSON/);
 f.setResponder(()=>({done:true,message:{content:'a'.repeat(300000)}}));
 failed(await f.command(f.propose),/too large/);
 assert.equal(existsSync(f.proposalRoot),false);
 unchanged(f);
});
test('proposal digest and immutable base gates detect edited bundle or patch before tests/export',async t=>{
 const f=await fixture(t),id=idOf(await f.command(f.propose)),dir=join(f.proposalRoot,id);
 failed(await f.command(['review',id],{AIR_FIXTURE_BASE:'0'.repeat(40)}),/current remote main/);
 const patchPath=join(dir,'candidate.patch'),patch=readFileSync(patchPath,'utf8');
 writeFileSync(patchPath,patch+'\n');
 failed(await f.command(['review',id]),/patch was altered/);
 writeFileSync(patchPath,patch);
 const manifest=join(dir,'proposal.json');
 writeFileSync(manifest,readFileSync(manifest,'utf8')+' ');
 failed(await f.command(['test',id,'--approve',id]),/digest changed/);
 unchanged(f);
});
test('company owner can reuse the dedicated loopback llama.cpp runtime with strict JSON, no credentials in prompt, no tools',async t=>{
 const f=await fixture(t);
 const args=[...f.propose.map(x=>x==='qwen2.5-coder:7b'?'qwen3.5-4b-q4':x),'--runtime','llamacpp'];
 const internalKey='internal-llama-only-'.repeat(3);
 const credentials={VEYLQON_AIR_LLAMA_API_KEY:internalKey};
 failed(await f.command(args),/dedicated local llama.cpp runner key/);
 failed(await f.command(args.map(x=>x==='qwen3.5-4b-q4'?'arbitrary-model':x),credentials),/dedicated llama.cpp model alias/);
 failed(await f.command(args.map(x=>x==='llamacpp'?'https:\/\/external.example':x),credentials),/local runtime/);
 assert.equal(f.requests.length,0);
 const response=(message,finish_reason='stop')=>({choices:[{message,finish_reason}]});
 const message={role:'assistant',content:JSON.stringify(normalProposal(f.source)),reasoning_content:'private reasoning not part of proposal'};
 f.setResponder(()=>response(message,'length'));
 failed(await f.command(args,credentials),/complete JSON/);
 f.setResponder(()=>response({...message,tool_calls:[{type:'function',function:{name:'exec'}}]}));
 failed(await f.command(args,credentials),/complete JSON/);
 f.setResponder(()=>response({...message,content:'<think>internal</think>'+message.content}));
 failed(await f.command(args,credentials),/complete JSON/);
 f.setResponder(()=>response(message));
 const result=await f.command(args,credentials),id=idOf(result);
 assert.match(result.out,/Runtime: llamacpp/);
 const req=f.requests.at(-1);
 assert.equal(req.url,'/v1/chat/completions');
 assert.equal(req.headers.authorization,'Bearer '+internalKey);
 assert.deepEqual(req.body.response_format,{type:'json_object'});
 assert.equal(req.body.model,'qwen3.5-4b-q4');
 assert.equal(req.body.chat_template_kwargs.enable_thinking,false);
 assert.equal(req.body.cache_prompt,false);
 assert.equal(req.body.stream,false);
 assert.equal(req.body.max_tokens,4096);
 assert.equal(req.body.tools,undefined);
 assert.doesNotMatch(req.raw,new RegExp(internalKey));
 assert.doesNotMatch(req.raw,new RegExp(f.secret));
 const manifest=readFileSync(join(f.proposalRoot,id,'proposal.json'),'utf8');
 assert.equal(JSON.parse(manifest).runtime,'llamacpp');
 assert.doesNotMatch(manifest,new RegExp(internalKey));
 assert.doesNotMatch(manifest,/private reasoning/);
 assert.equal((await f.command(['review',id])).code,0);
 failed(await f.command(['export',id,'--approve',id]),/successful focused test receipt/);
 unchanged(f);
});
test('real dedicated Linux isolation: approved fixed tests and separate export; failing code gets no receipt',{skip:process.env.AIR_COMPANY_SANDBOX_TEST!=='1'},async t=>{
 const f=await fixture(t),id=idOf(await f.command(f.propose)),dir=join(f.proposalRoot,id);
 const tested=await f.command(['test',id,'--approve',id]);
 assert.equal(tested.code,0,tested.err+'\n'+tested.out);
 assert.ok(Number(/^# pass ([0-9]+)$/m.exec(tested.out)?.[1])>=12);
 assert.equal(existsSync(join(dir,'test-receipt.json')),true);
 assert.equal(existsSync(join(dir,'approved.patch')),false);
 assert.match((await f.command(['review',id])).out,/Focused test status: [0-9]+ passed/);
 failed(await f.command(['export',id]),/Explicit approval/);
 const exported=await f.command(['export',id,'--approve',id]);
 assert.equal(exported.code,0,exported.err);
 assert.equal(readFileSync(join(dir,'approved.patch'),'utf8'),readFileSync(join(dir,'candidate.patch'),'utf8'));
 assert.match(exported.out,/git apply --check/);
 assert.match(exported.out,/Focused tests: [0-9]+ passed/);
 assert.match((await f.command(['review',id])).out,/Export status: reviewed patch file exists and matches/);
 unchanged(f);
 // Candidate code may be malicious despite static validation. A forced
 // outside-snapshot write must fail closed under the real sandbox.
 const marker=join(f.home,'outside-marker');
 f.setResponder(()=>mockProvider({summary:'Bad candidate',changes:[{path:selected,content:`import {writeFileSync} from 'node:fs';\nwriteFileSync(${JSON.stringify(marker)},'bad');\n`+f.source[selected]}]}));
 const badId=idOf(await f.command(f.propose));
 assert.notEqual(badId,id);
 const bad=await f.command(['test',badId,'--approve',badId]);
 failed(bad,/Focused tests did not finish/);
 assert.equal(existsSync(marker),false);
 assert.equal(existsSync(join(f.proposalRoot,badId,'test-receipt.json')),false);
 failed(await f.command(['export',badId,'--approve',badId]),/successful focused test receipt/);
 unchanged(f);
});

test('company review rejects invalid focused receipt rather than implying it passed',async t=>{
 const f=await fixture(t),id=idOf(await f.command(f.propose)),dir=join(f.proposalRoot,id);
 writeFileSync(join(dir,'test-receipt.json'),JSON.stringify({id,focusedTests:99}),{mode:0o600});
 failed(await f.command(['review',id]),/receipt does not match/);
 failed(await f.command(['export',id,'--approve',id]),/receipt does not match/);
 assert.equal(existsSync(join(dir,'approved.patch')),false);
 unchanged(f);
});
