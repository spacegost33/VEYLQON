import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eligibleRows,checkChoice,nextFlashReview,toggleLesson,lessonURL,safeSource,practiceResult,progressSummary,validSession,emailReady,formDefaults,payload,dateKey,statusFor,catalog,catalogData} from '../src/model.mjs';
const q={kind:'nl.questions',id:'q',subject:'s',title:'Q',format:'MCQ',options:'a\nb\nc\nd',correctOption:2,answer:'B'};
const w={...q,id:'w',format:'Written',answer:'Reference'};
const f={kind:'nl.flashcards',id:'f',due:'2026-12-24',interval:1,answer:'X'};
const rows=[q,w,f,{...q,id:'bad',options:'a'}, {...q,id:'deleted',deleted:true}];
test('practice pools isolate valid mode, subject and due cards',()=>{
 assert.deepEqual(eligibleRows(rows,'MCQ','s','2026-12-24').map(x=>x.id),['q']);
 assert.deepEqual(eligibleRows(rows,'Written','s','2026-12-24').map(x=>x.id),['w']);
 assert.equal(eligibleRows(rows,'Flashcards','','2026-12-23').length,0);
 assert.equal(eligibleRows(rows,'Flashcards','','2026-12-24').length,1);
 assert.equal(checkChoice(q,1),true);assert.equal(checkChoice(q,0),false);
 assert.equal(nextFlashReview(f,true,'2026-12-24').due,'2026-12-26');
 assert.equal(nextFlashReview(f,false,'2026-12-31').due,'2027-01-01');
});
test('course completion and source link guard preserve provider URLs',()=>{
 const c=catalogData(catalog[0]), key='video:JP7ITIXGpHk',one=toggleLesson(c,key),zero=toggleLesson(one,key);
 assert.equal(one.completed,1);assert.equal(zero.completed,0);
 assert.throws(()=>toggleLesson(c,'invalid'));
 assert.equal(safeSource('javascript:alert(1)'),'');assert.equal(safeSource('http://example.test'),'');
 assert.equal(safeSource('https://user:pwd@example.test'),'');
 assert.equal(lessonURL({type:'video',id:'JP7ITIXGpHk'}),'https://www.youtube.com/watch?v=JP7ITIXGpHk');
 assert.equal(lessonURL({type:'video',id:'abc?redirect=https://malicious.test'}),'');
});
test('session validity, expiry, email gate, and practice results',()=>{
 const s={origin:'https://example.test',token:'a'.repeat(43),user:{id:'a',emailRequired:true,emailVerified:false},expires:'2026-12-25T00:00:00Z'};
 assert.equal(validSession(s.origin,s,Date.parse('2026-12-24')),true);assert.equal(validSession('https://other.test',s,Date.parse('2026-12-24')),false);assert.equal(validSession(s.origin,s,Date.parse('2026-12-26')),false);assert.equal(emailReady(s),false);assert.equal(emailReady({...s,user:{...s.user,emailVerified:true}}),true);
 assert.deepEqual(practiceResult({mode:'MCQ',items:[q],correct:1,at:0,subject:'s'},'2026-12-24',60000),{title:'MCQ practice',subject:'s',date:'2026-12-24',correct:1,total:1,mode:'MCQ',minutes:1});
 assert.equal(dateKey('Asia/Kolkata',new Date('2026-12-23T20:00:00Z')),'2026-12-24');
});
test('draft schema validation and real learner metrics',()=>{
 const schema={fields:{title:{type:'text',required:true,label:'Title'},count:{type:'number',integer:true,min:1,default:2,label:'Count'}}};
 assert.deepEqual(formDefaults(schema,null,'2026-12-24'),{title:'',count:2});assert.throws(()=>payload(schema,{title:'X',count:'2.4'}));assert.throws(()=>payload(schema,{title:'',count:2}));
 const assign={kind:'nl.assignments',id:'a',task:'t',due:'2026-12-24',done:false};
 assert.equal(statusFor(assign,[{id:'t',status:'Completed'}],'2026-12-24'),'Completed');
 const s=progressSummary([...rows,assign,{kind:'nl.results',correct:3,total:4,minutes:5}],[{id:'t',status:'Completed'}],'2026-12-24');
 assert.equal(s.practiceAccuracy,75);assert.equal(s.due,0);assert.equal(s.minutes,5);
});
