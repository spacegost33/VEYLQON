import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studyTutor} from '../web/products/learn/tutor.js';
class Fake {
 constructor(tag='text'){this.tag=tag;this.children=[];this.value='';this.checked=false;this.disabled=false;this.textContent='';this.events={};this.style={};}
 append(...n){this.children.push(...n);}
 replaceChildren(...n){this.children=n;}
 setAttribute(){}
 addEventListener(name,fn){this.events[name]=fn;}
 focus(){}
 get options(){return this.children.filter(n=>n?.tag==='option');}
 async click(){if(!this.disabled)await this.events.click?.({currentTarget:this});}
}
globalThis.Node=Fake;globalThis.document={createElement:t=>new Fake(t),createTextNode:t=>Object.assign(new Fake(),{textContent:String(t)})};
const walk=n=>[n,...n.children.flatMap(x=>x instanceof Fake?walk(x):[])];
const text=n=>walk(n).map(x=>x.textContent).filter(Boolean).join(' ');
const byText=(root,tag,label)=>walk(root).find(x=>x.tag===tag&&text(x)===label);

test('web tutor renders and sends exactly reviewed text, keeps previous exchange optional, no auto-record transmission',async()=>{
 const calls=[],clean=[];
 const records={'nl.questions':[{id:'q',title:'Explain DNS',answer:'Saved-only secret',marks:10,subject:'s'}],'nl.subjects':[{id:'s',title:'Networks'}],'nl.papers':[]};
 const c={get:k=>records[k]||[],cleanup:f=>clean.push(f),go(){},api:async(...a)=>{calls.push(a);return {reply:'Friendly explanation'};}};
 const root=studyTutor(c);
 const field=walk(root).find(x=>x.tag==='textarea');field.value='Explain TCP';
 await byText(root,'button','Review prompt to AIR').click();
 assert.equal(calls.length,0);assert.match(text(root),/Review exactly what will be sent/);
 await byText(root,'button','Send this prompt').click();
 assert.equal(calls.length,1);assert.equal(calls[0][0],'/api/ai/chat');assert.equal(calls[0][2].provider,'veylqon');assert.match(calls[0][2].messages[0].content,/Explain TCP/);assert.ok(!JSON.stringify(calls).includes('Saved-only secret'));assert.match(text(root),/Friendly explanation/);
 field.value='Make it easy';
 await byText(root,'button','Review prompt to AIR').click();
 assert.match(text(root),/Previous AIR reply/);
 await byText(root,'button','Cancel').click();assert.equal(calls.length,1);
 const check=walk(root).find(x=>x.tag==='input');check.checked=false;check.onchange();
 await byText(root,'button','Review prompt to AIR').click();
 await byText(root,'button','Send this prompt').click();assert.equal(calls[1][2].messages.length,1);
 clean.forEach(f=>f());
});
test('saved drill works without any network and displays reference only on reveal',async()=>{
 const c={get:k=>k==='nl.questions'?[{id:'a',title:'DNS?',answer:'A saved reference',marks:5}]:[],cleanup(){},go(){},api(){throw Error('Must not call cloud');}};
 const root=studyTutor(c);
 await byText(root,'button','Start 5-question recall').click();assert.match(text(root),/Recall 1 \/ 1/);assert.ok(!text(root).includes('A saved reference'));
 await byText(root,'button','Show reference answer').click();assert.match(text(root),/A saved reference/);
 await byText(root,'button','Needs revision').click();assert.match(text(root),/Recall complete/);assert.match(text(root),/Revise: DNS\?/);
 await byText(root,'button','Revise: DNS?').click();assert.match(text(root),/Point 1 \/ 1/);assert.match(text(root),/A saved reference/);
});
