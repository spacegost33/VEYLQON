import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {input,simpleForm} from '../web/core/ui.js';

// Minimal DOM test double; validates behavior of the real UI factory without a browser dependency.
class TestNode{
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};this.style={};this.id='';this.type='';this.value='';this.textContent='';}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='type'||k==='id')this[k]=String(v);}
 addEventListener(k,fn){this.events[k]=fn;}
 append(n){this.children.push(n);}
 async fire(k){return this.events[k]?.({preventDefault(){},currentTarget:this})}
 querySelector(s){const found=walk(this).find(x=>s==='button[type=submit]'?x.tag==='button'&&x.type==='submit':s==='input'?x.tag==='input':false);return found;}
}
function walk(n){return [n,...n.children.filter(x=>x instanceof TestNode).flatMap(walk)]}
globalThis.Node=TestNode;globalThis.document={createElement:t=>new TestNode(t),createTextNode:t=>String(t),querySelector:()=>null};
function toggle(f){return walk(f.node).find(x=>x.tag==='button')}
test('password hidden initially; each show/hide control is independent and never submits',async()=>{
 const a=input('Password','password','synthetic-a',{autocomplete:'current-password'}),b=input('Confirm password','password','synthetic-b');
 assert.equal(a.input.type,'password');assert.equal(b.input.type,'password');assert.notEqual(a.input.id,b.input.id);
 assert.equal(toggle(a).type,'button');assert.equal(toggle(a).attrs['aria-controls'],a.input.id);
 await toggle(a).fire('click');assert.equal(a.input.type,'text');assert.equal(b.input.type,'password');assert.equal(toggle(a).attrs['aria-label'],'Hide Password');assert.equal(toggle(a).attrs['aria-pressed'],'true');
 await toggle(a).fire('click');assert.equal(a.input.type,'password');assert.equal(a.input.value,'synthetic-a');
 await toggle(b).fire('click');b.hidePassword();assert.equal(b.input.type,'password');
 await toggle(a).fire('click');a.input.value='';await a.input.fire('input');assert.equal(a.input.type,'password');
 assert.equal(toggle(input('Email','email')),undefined);
});
test('simple form targets its submit button and masks revealed password on submit',async()=>{
 const p=input('Password','password','synthetic');await toggle(p).fire('click');
 let called=false;const form=simpleForm([p],async()=>{called=true;assert.equal(p.input.type,'password');assert.equal(form.querySelector('button[type=submit]').disabled,true);assert.notEqual(toggle(p).disabled,true)},'Save');
 await form.fire('submit');assert.equal(called,true);assert.equal(form.querySelector('button[type=submit]').disabled,false);
});
test('native implementations have matching ephemeral control with all authentication surfaces wired',()=>{
 const root=new URL('../',import.meta.url);
 const apps=['air','health','learn','life-os','shop'];
 const modules=apps.map(app=>fs.readFileSync(new URL('apps/'+app+'-mobile/src/password-input.js',root),'utf8'));
 assert.equal(new Set(modules).size,1);assert.match(modules[0],/visibility.key===visibilityKey/);assert.match(modules[0],/secureTextEntry=\{!shown\}/);assert.match(modules[0],/accessibilityRole="button"/);assert.doesNotMatch(modules[0],/SecureStore|AsyncStorage|console\./);
 for(const app of apps.filter(app=>app!=='health'))assert.match(fs.readFileSync(new URL('apps/'+app+'-mobile/'+(app==='learn'?'LegacyLearnApp.js':'App.js'),root),'utf8'),/import PasswordInput/);
 const sq=fs.readFileSync(new URL('web/mentorslate/runtime.js',root),'utf8');
 assert.match(sq,/togglePasswordVisibility/);assert.match(sq,/input\.type=input\.type==='password'\?'text':'password'/);
 for(const id of ['L004','L005','L008','T004','T005'])assert.match(fs.readFileSync(new URL('web/mentorslate/s/'+id+'.html',root),'utf8'),/type="password"/);
 assert.match(fs.readFileSync(new URL('apps/learn-mobile/App.js',root),'utf8'),/<LegacyLearnApp\/>/);
 // Fitvyn now renders the authentic Stitch HTML instead of the previous React Native form.
 const core=fs.readFileSync(new URL('scripts/fitvyn-stitch/wiring/core.js',root),'utf8');
 assert.match(core,/function passwordToggle/);assert.match(core,/f\.type=show\?'text':'password'/);
 assert.match(core,/passwordToggle\(byLabel\('Toggle new password visibility'\),'#new-password'/);
 assert.match(core,/passwordToggle\(byLabel\('Toggle confirm password visibility'\),'#confirm-password'/);
 assert.match(core,/function baseAuth\(\)/);
 const compiled=fs.readFileSync(new URL('apps/health-mobile/src/stitch-generated/screen-003.js',root),'utf8');
 assert.match(compiled,/type=\\"password\\"/);
 const health=fs.readFileSync(new URL('apps/health-mobile/src/auth-experience.js',root),'utf8');
 for(const label of ['Password','Password (12+ characters)','Confirm Password','New password (12+ characters)','Confirm new password'])assert.ok(health.includes('label="'+label+'"'));
 assert.equal((health.match(/visibilityKey=\{screen\+/g)||[]).length,5);
 const web=fs.readFileSync(new URL('web/core/public.js',root),'utf8');assert.match(web,/hidePasswords\(\);const b=form.querySelector\('button\[type=submit\]'\)/);assert.match(web,/addEventListener\('input',hidePasswords\)/);
});
