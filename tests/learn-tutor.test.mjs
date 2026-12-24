import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studyModules,tutorQuestions,canPractice,startTutorPractice,revealTutorAnswer,finishTutorAnswer,tutorRecap,savedAnswerSteps,prepareTutorRequest,tutorRequestReview,tutorDraftFor,tutorReply} from '../web/core/learn-tutor.js';
const q={id:'a',subject:'s',module:'3',title:'Explain DNS',answer:'Definition\nMaps names to addresses',marks:10};
const m={id:'b',subject:'s',module:'4',title:'DNS port?',format:'MCQ',options:'53\n80\n22\n443',correctOption:1,marks:2};
const rows=[q,m,{...q,id:'c',title:'Other',mastered:true},{...q,id:'d',subject:'t',module:'5'},{...q,id:'e',deleted:true,module:'9'}];
test('saved revision prioritizes weak questions, exact evidence, modules, and subjects',()=>{
 assert.deepEqual(studyModules(rows,'s'),['3','4']);
 const papers=[{id:'p',subject:'s',title:'Paper',source:'https://example.test/a',questions:'Explain DNS'},{id:'p2',subject:'s',title:'Duplicate',source:'https://example.test/a',questions:'Explain DNS'},{id:'x',subject:'t',questions:'Explain DNS'}];
 const r=tutorQuestions(rows,papers,{subject:'s',module:'3'});
 assert.deepEqual(r.map(q=>q.id),['a','c']);assert.equal(r[0].frequency,1);
 assert.deepEqual(savedAnswerSteps(q),['Definition','Maps names to addresses']);
 assert.deepEqual(savedAnswerSteps({...q,answer:''}),[]);
 assert.ok(!canPractice({...m,correctOption:5}));assert.ok(!canPractice({...q,answer:' '}));
});
test('MCQ scores actual key, written review is manual, no double answer',()=>{
 let s=startTutorPractice([m,q,{...q,answer:''}]);assert.equal(s.items.length,2);
 assert.equal(finishTutorAnswer(s,true),s);
 assert.equal(revealTutorAnswer(s,4),s);
 s=revealTutorAnswer(s,1);assert.equal(revealTutorAnswer(s,0),s);
 s=finishTutorAnswer(s,true);s=revealTutorAnswer(s);s=finishTutorAnswer(s,true);
 assert.deepEqual(tutorRecap(s),{completed:2,correct:1,weak:[{id:'b',title:'DNS port?',correct:false,type:'MCQ'}],total:2});
});
test('provider fixed, prompt bounded, no record fields or implicit prior context',()=>{
 let r=prepareTutorRequest({text:'DNS',mode:'Exam-ready answer',language:'English + Kannada',marks:10,records:[{secret:'hidden'}]});
 assert.equal(r.provider,'veylqon');assert.equal(r.mode,'Study');assert.equal(r.messages.length,1);
 assert.match(r.messages[0].content,/10 marks/);assert.match(r.messages[0].content,/Do not invent/);assert.ok(!JSON.stringify(r).includes('hidden'));
 r=prepareTutorRequest({text:'Try again',mode:'Quiz me',previous:{question:'DNS?',reply:'Answer this first'}});
 assert.equal(r.messages.length,3);assert.match(tutorRequestReview(r),/Previous AIR reply/);
 const max=prepareTutorRequest({text:'x'.repeat(4000),previous:{question:'y'.repeat(4000),reply:'z'.repeat(8000)}});assert.ok(max.messages.reduce((n,m)=>n+m.content.length,0)<12000);assert.equal(max.messages[0].content.length,2500);
 assert.throws(()=>prepareTutorRequest({text:' ',language:'English'}));
 assert.throws(()=>prepareTutorRequest({text:'x'.repeat(4001)}));
 assert.throws(()=>prepareTutorRequest({text:'DNS',mode:'unsafe'}));
 assert.throws(()=>prepareTutorRequest({text:'DNS',previous:{reply:'x'}}));
 assert.throws(()=>tutorReply({reply:''}));assert.equal(tutorReply({reply:'  Answer  '}),'Answer');
 assert.equal(tutorDraftFor(q,'CN'),'Subject: CN\nModule: 3\nQuestion: Explain DNS');
});
