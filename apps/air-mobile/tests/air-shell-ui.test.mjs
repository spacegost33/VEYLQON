import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const req=createRequire(import.meta.url),babel=req('@babel/core');
const source=fs.readFileSync(new URL('../App.js',import.meta.url),'utf8');
const start=source.indexOf('const AIR_THEME='),end=source.indexOf('\nfunction UpdateNotice',start);
assert.ok(start>=0&&end>start,'UI component source');
const compiled=babel.transformSync(source.slice(start,end)+'\nmodule.exports={AIR_THEME,AirOperatingModes,AirHeader};',{babelrc:false,configFile:false,plugins:[req.resolve('@babel/plugin-transform-react-jsx')]}).code;
const React={createElement:(type,props,...children)=>({type,props:{...props,children}})};
const mod={exports:{}};
new Function('React','StyleSheet','View','Text','Pressable','module',compiled)(React,{create:x=>x},'View','Text','Pressable',mod);
const {AIR_THEME,AirOperatingModes,AirHeader}=mod.exports;
function all(root,pred){if(!root||typeof root!=='object')return [];if(Array.isArray(root))return root.flatMap(x=>all(x,pred));return [...(pred(root)?[root]:[]),...all(root.props?.children,pred)]}
const byLabel=(root,label)=>all(root,e=>e.props?.accessibilityLabel===label)[0];
test('operating modes show a setup requirement without granting anything internally',()=>{
 const calls=[],tree=AirOperatingModes({selected:'standby',commandModeInfo:{state:'locked',active:false,canActivate:false},busy:false,onStandby:()=>calls.push('standby'),onCompanion:()=>calls.push('companion'),onCommand:()=>calls.push('command')});
 assert.match(JSON.stringify(tree),/SETUP REQUIRED/);
 assert.match(JSON.stringify(tree),/not unrestricted screen control/);
 assert.equal(byLabel(tree,'Standby').props.accessibilityState.selected,true);
 assert.equal(byLabel(tree,'Command Mode').props.accessibilityState.selected,false);
 byLabel(tree,'Command Mode').props.onPress();byLabel(tree,'Companion').props.onPress();
 assert.deepEqual(calls,['command','companion']);
});
test('operating modes reflect runtime state and disable mode changes while the session is busy',()=>{
 const tree=AirOperatingModes({selected:'command',commandModeInfo:{state:'active',active:true,canActivate:true},busy:true,onStandby:()=>{},onCompanion:()=>{},onCommand:()=>{}});
 assert.equal(byLabel(tree,'Command Mode').props.accessibilityState.selected,true);
 assert.doesNotMatch(JSON.stringify(tree),/SETUP REQUIRED/);
 assert.ok(['Standby','Companion','Command Mode'].every(label=>byLabel(tree,label).props.disabled));
});
test('header uses explicit status copy and parent VEYLQON brand',()=>{
 const tree=AirHeader({status:'VOICE OFF'});
 assert.match(JSON.stringify(tree),/VOICE OFF/);assert.match(JSON.stringify(tree),/VEYLQON/);
 assert.ok(all(tree,e=>e.props?.accessibilityLiveRegion==='polite').length);
});
const lum=hex=>{const channels=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]};
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test('crimson AIR uses parent neutral surfaces and accessible text contrast',()=>{
 assert.equal(AIR_THEME.bg,'#151B20');assert.equal(AIR_THEME.card,'#1E272D');assert.equal(AIR_THEME.line,'#35434B');
 for(const bg of [AIR_THEME.bg,AIR_THEME.card,AIR_THEME.selected]){
   assert.ok(contrast(AIR_THEME.accent,bg)>=4.5);assert.ok(contrast(AIR_THEME.muted,bg)>=4.5);assert.ok(contrast(AIR_THEME.text,bg)>=4.5);
 }
 assert.ok(contrast('#FFFFFF',AIR_THEME.primary)>=4.5);
});
test('voice preview delegates to speech even before neural readiness and always resumes paused wake',()=>{
 const preview=source.slice(source.indexOf('label="Preview AIR voice"'),source.indexOf('OwnerVoiceSettings guided'));
 assert.match(preview,/await speech\(sample,local\.language\)/);
 assert.doesNotMatch(preview,/neuralVoiceStatus!==['"]ready['"]/);
 assert.match(preview,/finally\{if\(paused\)await bridge\.resumeWake\(account\)/);
 assert.match(preview,/await refresh\(\)/);
});
