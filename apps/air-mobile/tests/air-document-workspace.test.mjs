import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as policy from '../src/air-document-policy.mjs';
import * as codePolicy from '../src/air-code-workspace.mjs';
import * as agentClient from '../src/agent-client.mjs';
const require=createRequire(import.meta.url);
const babel=require('@babel/core');
const account='https://veylqon.example|owner-1';
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}};

function fixture({open=async()=>({name:'notes.md',content:'Hello ಕನ್ನಡ',bytes:Buffer.byteLength('Hello ಕನ್ನಡ')}),exporter=async(_a,_f,c)=>({bytes:Buffer.byteLength(c)}),accountKey=account,draft=null,modelAccess=null,reviewer=agentClient.streamAirAgent,runner=agentClient.executeReviewedPythonDraft}={}){
 let cursor=0,dirty=true,effects=[],tree,props={account:accountKey,suggestedDraft:draft,modelAccess},dialog;
 const slots=[],events=[],listeners=new Set();
 const react={
  createElement(type,p,...children){return {type,props:{...(p||{}),children}}},
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],value=>{const n=typeof value==='function'?value(slots[i]):value;if(!Object.is(n,slots[i])){slots[i]=n;dirty=true}}]},
  useRef(initial){const i=cursor++;return slots[i]??(slots[i]={current:initial})},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.length!==old.deps.length||deps.some((d,j)=>!Object.is(d,old.deps[j])))effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()}})}
 };
 const rn={NativeModules:{AirDocumentWorkspace:{
  openText:async(...args)=>{events.push(['open',...args]);return open(...args)},
  exportText:async(...args)=>{events.push(['save',...args]);return exporter(...args)},
  cancel:(...args)=>events.push(['cancel',...args])
 }},AppState:{currentState:'active',addEventListener:(_event,fn)=>{listeners.add(fn);return {remove:()=>listeners.delete(fn)}}},Alert:{alert:(title,detail,buttons,options)=>{dialog={title,detail,buttons,options};events.push(['review',title,detail])}},StyleSheet:{create:x=>x}};
 for(const tag of ['View','Text','Pressable','TextInput'])rn[tag]=tag;
 const modules={react,'react-native':rn,'./air-document-policy.mjs':policy,'./air-code-workspace.mjs':codePolicy,'./agent-client.mjs':{streamAirAgent:opts=>{events.push(['network-review',opts]);return reviewer(opts)},executeReviewedPythonDraft:opts=>{events.push(['network-run',opts]);return runner(opts)}}};
 const code=babel.transformSync(fs.readFileSync(new URL('../src/air-document-workspace.js',import.meta.url),'utf8'),{babelrc:false,configFile:false,plugins:[require.resolve('@babel/plugin-transform-react-jsx'),require.resolve('@babel/plugin-transform-modules-commonjs')]}).code;
 const mod={exports:{}};new Function('require','module','exports',code)(n=>{assert.ok(n in modules,n);return modules[n]},mod,mod.exports);
 function all(root,pred){if(!root||typeof root!=='object')return [];if(Array.isArray(root))return root.flatMap(x=>all(x,pred));return [...(pred(root)?[root]:[]),...all(root.props?.children,pred)]}
 async function flush(){for(let i=0;i<70;i++){await Promise.resolve();if(!dirty)continue;dirty=false;cursor=0;effects=[];tree=mod.exports.default(props);for(const effect of effects)effect()}}
 return {events,flush,btn:label=>all(tree,e=>e.props?.label===label)[0]?.props,input:label=>all(tree,e=>e.type==='TextInput'&&e.props.accessibilityLabel===label)[0]?.props,
  respond:ok=>{const d=dialog;assert.ok(d);dialog=null;d.buttons[ok?1:0].onPress()},
  update:p=>{props={...props,...p};dirty=true},
  state:s=>{rn.AppState.currentState=s;for(const fn of listeners)fn(s)},
  close:()=>slots.forEach(s=>s?.cleanup?.())
 };
}

test('actual document UI reads only on button; locally edited text is saved only after review',async()=>{
 const f=fixture();try{
  await f.flush();assert.deepEqual(f.events,[]);
  await f.btn('Choose document to read').onPress();await f.flush();
  assert.deepEqual(f.events,[['open',account]]);
  assert.equal(f.input('Review and edit exact document draft').value,'Hello ಕನ್ನಡ');
  f.input('Review and edit exact document draft').onChangeText('reviewed content\r\n🙂');await f.flush();
  f.input('Output filename').onChangeText('../unsafe.py');await f.flush();
  assert.equal(f.btn('Review and save as new document').disabled,true);
  f.input('Output filename').onChangeText('safe.py');await f.flush();
  let task=f.btn('Review and save as new document').onPress();await f.flush();
  assert.ok(f.events.some(e=>e[0]==='review'&&e[2].includes('safe.py')));
  assert.ok(!f.events.some(e=>e[0]==='save'));
  f.respond(false);await task;await f.flush();assert.ok(!f.events.some(e=>e[0]==='save'));
  task=f.btn('Review and save as new document').onPress();await f.flush();f.respond(true);await task;await f.flush();
  assert.deepEqual(f.events.filter(e=>e[0]==='save'),[['save',account,'safe.py','reviewed content\r\n🙂']]);
 }finally{f.close()}
});
test('draft is never automatically imported, saved, or exposed in guest mode',async()=>{
 const draft={filename:'sample.py',content:'print(1)'};
 const f=fixture({draft});try{
  await f.flush();assert.equal(f.input('Review and edit exact document draft').value,'');
  f.btn('Use latest AIR code draft').onPress();await f.flush();assert.equal(f.input('Review and edit exact document draft').value,draft.content);
  assert.deepEqual(f.events,[]);
  f.state('background');await f.flush();assert.equal(f.input('Review and edit exact document draft').value,'');
 }finally{f.close()}
 const guest=fixture({accountKey:'',draft});try{await guest.flush();assert.equal(guest.btn('Choose document to read').disabled,true);await guest.btn('Choose document to read').onPress();assert.deepEqual(guest.events,[])}finally{guest.close()}
});
test('system picker background handoff accepted only once, stale account results discarded',async()=>{
 const d=defer(),f=fixture({open:()=>d.promise});try{
  await f.flush();const task=f.btn('Choose document to read').onPress();
  f.state('background');f.state('active');await f.flush();
  f.update({account:'https://veylqon.example|owner-2'});await f.flush();
  d.resolve({name:'old.txt',content:'private',bytes:7});await task;await f.flush();
  assert.equal(f.input('Review and edit exact document draft').value,'');
  assert.ok(f.events.some(e=>e[0]==='cancel'&&e[1]===account));
 }finally{f.close()}
 const d2=defer(),g=fixture({open:()=>d2.promise});try{
  await g.flush();const task=g.btn('Choose document to read').onPress();
  g.state('background');g.state('active');await g.flush();
  d2.resolve({name:'chosen.txt',content:'abc',bytes:3});await task;await g.flush();assert.equal(g.input('Review and edit exact document draft').value,'abc');
 }finally{g.close()}
});
test('leaving AIR during review prevents later accepted dialog from writing',async()=>{
 const f=fixture();try{
  await f.flush();f.input('Review and edit exact document draft').onChangeText('draft');await f.flush();
  const task=f.btn('Review and save as new document').onPress();await f.flush();f.state('background');f.state('active');await f.flush();
  f.respond(true);await task;await f.flush();
  assert.ok(!f.events.some(e=>e[0]==='save'));assert.equal(f.input('Review and edit exact document draft').value,'');
 }finally{f.close()}
});
test('existing draft survives declined replacement and a cancelled Android picker',async()=>{
 const f=fixture({open:async()=>null,draft:{filename:'sample.py',content:'print(1)'}});
 try{
  await f.flush();f.input('Review and edit exact document draft').onChangeText('unsaved text');await f.flush();
  let task=f.btn('Choose document to read').onPress();await f.flush();f.respond(false);await task;await f.flush();
  assert.equal(f.input('Review and edit exact document draft').value,'unsaved text');
  assert.ok(!f.events.some(e=>e[0]==='open'));
  task=f.btn('Choose document to read').onPress();await f.flush();f.respond(true);await task;await f.flush();
  assert.equal(f.input('Review and edit exact document draft').value,'unsaved text');
  assert.equal(f.events.filter(e=>e[0]==='open').length,1);
  task=f.btn('Use latest AIR code draft').onPress();await f.flush();f.respond(false);await task;await f.flush();
  assert.equal(f.input('Review and edit exact document draft').value,'unsaved text');
 }finally{f.close()}
});

const example={filename:'sample.py',language:'python',content:'print(1)'};
const access={origin:'https://veylqon.example',token:'session',execution:true,language:'en'};
async function enterCode(f){
 await f.flush();f.input('Output filename').onChangeText(example.filename);f.input('Review and edit exact document draft').onChangeText(example.content);await f.flush();
 f.input('Source review request').onChangeText('Print 2 instead.');await f.flush();
}
test('actual coding workspace: exact separate source consent, replacement review, editor acceptance, independent export',async()=>{
 const changed={...example,content:'print(2)'};
 const f=fixture({modelAccess:access,reviewer:async opts=>{assert.equal(opts.workspaceConsent,true);assert.deepEqual(opts.workspaceContext,{operation:'revise',source:example});return {reply:'Changed number.',artifact:changed}}});
 try{
  await enterCode(f);
  let task=f.btn('Review and ask for code changes').onPress();await f.flush();
  assert.ok(f.events.some(e=>e[0]==='review'&&e[2].includes(example.content)&&e[2].includes('Print 2 instead.')));
  assert.ok(!f.events.some(e=>e[0]==='network-review'));f.respond(false);await task;await f.flush();
  assert.ok(!f.events.some(e=>e[0]==='network-review'));
  task=f.btn('Review and ask for code changes').onPress();await f.flush();f.respond(true);await task;await f.flush();
  assert.equal(f.input('Review and edit exact document draft').value,example.content);
  assert.ok(f.btn('Accept reviewed replacement into editor'));
  task=f.btn('Accept reviewed replacement into editor').onPress();await f.flush();f.respond(true);await task;await f.flush();
  assert.equal(f.input('Review and edit exact document draft').value,changed.content);
  assert.ok(!f.events.some(e=>e[0]==='save'||e[0]==='network-run'));
  task=f.btn('Review and save as new document').onPress();await f.flush();f.respond(true);await task;await f.flush();
  assert.deepEqual(f.events.filter(e=>e[0]==='save'),[['save',account,example.filename,changed.content]]);
 }finally{f.close()}
});
test('stale review, revoked permission and Python runner each fail or require confirmation',async()=>{
 const deferred=defer(),f=fixture({modelAccess:access,reviewer:()=>deferred.promise,runner:async opts=>{assert.equal(opts.confirmed,true);assert.deepEqual(opts.artifact,example);return {status:'completed',stdout:'1',stderr:'',exitCode:0}}});
 try{
  await enterCode(f);
  let task=f.btn('Review and ask for code changes').onPress();await f.flush();f.respond(true);await f.flush();
  f.update({modelAccess:null});await f.flush();
  assert.equal(f.events.find(e=>e[0]==='network-review')[1].signal.aborted,true);
  deferred.resolve({reply:'changed',artifact:{...example,content:'print(3)'}});await task;await f.flush();
  assert.equal(f.btn('Accept reviewed replacement into editor'),undefined);
  assert.equal(f.input('Review and edit exact document draft').value,example.content);
  f.update({modelAccess:access});await f.flush();
  task=f.btn('Review and run editor Python once').onPress();await f.flush();assert.ok(!f.events.some(e=>e[0]==='network-run'));f.respond(false);await task;await f.flush();
  assert.ok(!f.events.some(e=>e[0]==='network-run'));
  task=f.btn('Review and run editor Python once').onPress();await f.flush();f.respond(true);await task;await f.flush();
  assert.equal(f.events.filter(e=>e[0]==='network-run').length,1);
 }finally{f.close()}
});
