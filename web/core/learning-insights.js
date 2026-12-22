import {dayAdd} from './domain.js';
import {assignmentState,roadmapSteps} from './academic-model.js';
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const num=x=>Math.max(0,Number.isFinite(Number(x))?Number(x):0);
const pct=(a,b)=>b?Math.round(a/b*100):null;
export function resourceMatches(r,{query='',type='',subject='',saved=false}={},subjects=[]){const s=subjects.find(s=>s.id===r.subject);return (!type||r.type===type)&&(!subject||r.subject===subject)&&(!saved||r.favorite)&&[r.title,r.notes,r.link,r.tags,s?.title].join(' ').toLowerCase().includes(query.trim().toLowerCase());}
export function learningReport(get,from,to,today){
 if(!valid(from)||!valid(to)||from>to||to>today)throw Error('Choose valid dates ending no later than today.');
 const count=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;if(count>366)throw Error('Choose at most 366 days.');
 const rows=Array.from({length:count},(_,i)=>({date:dayAdd(from,i),studyMinutes:0,practiceMinutes:0,attempts:0,correct:0,questions:0,mcqCorrect:0,mcqQuestions:0})),map=new Map(rows.map(r=>[r.date,r]));
 const tasks=get('lo.tasks'),learnTaskIds=new Set(tasks.filter(t=>['VEYLQON Learn','NOVA Learn'].includes(t.project)).map(t=>t.id));
 for(const f of get('lo.focus'))if(f.mode!=='Break'&&learnTaskIds.has(f.task)&&map.has(f.date))map.get(f.date).studyMinutes+=num(f.minutes);
 const results=get('nl.results').filter(r=>map.has(r.date));for(const r of results){const d=map.get(r.date),total=num(r.total),correct=Math.min(total,num(r.correct));d.practiceMinutes+=num(r.minutes);d.attempts++;d.questions+=total;d.correct+=correct;if(r.mode==='MCQ'){d.mcqCorrect+=correct;d.mcqQuestions+=total;}}
 const totals=Object.fromEntries(Object.keys(rows[0]).filter(k=>k!=='date').map(k=>[k,rows.reduce((a,r)=>a+r[k],0)]));
 const target=num(get('nl.profile')[0]?.minutes)||30;
 const courses=get('nl.courses'),assignments=get('nl.assignments'),paths=get('nl.roadmaps'),qs=get('nl.questions');
 const subjects=get('nl.subjects').map(s=>{const q=qs.filter(q=>q.subject===s.id),r=results.filter(r=>r.subject===s.id);const total=r.reduce((a,x)=>a+num(x.total),0),correct=r.reduce((a,x)=>a+Math.min(num(x.correct),num(x.total)),0);return {id:s.id,title:s.title,exam:s.exam,questions:q.length,mastered:q.filter(q=>q.mastered).length,accuracy:pct(correct,total),attempts:r.length};});
 return {rows,totals,target,targetDays:rows.filter(r=>r.studyMinutes>=target).length,accuracy:pct(totals.correct,totals.questions),mcqAccuracy:pct(totals.mcqCorrect,totals.mcqQuestions),activeDays:rows.filter(r=>r.studyMinutes>0||r.attempts>0).length,subjects,courses:courses.map(c=>({title:c.title,total:num(c.total),completed:Math.min(num(c.total),num(c.completed))})),completedCourses:courses.filter(c=>num(c.total)>0&&num(c.completed)>=num(c.total)).length,assignmentTotal:assignments.length,assignmentDone:assignments.filter(a=>assignmentState(a,tasks.find(t=>t.id===a.task),today)==='Completed').length,assignmentOverdue:assignments.filter(a=>assignmentState(a,tasks.find(t=>t.id===a.task),today)==='Overdue').length,pathTotal:paths.length,pathDone:paths.filter(r=>{const s=roadmapSteps(r);return s.length&&s.every(x=>x.done);}).length};
}
export function learningCsv(report){const keys=['date','studyMinutes','practiceMinutes','attempts','correct','questions','mcqCorrect','mcqQuestions'];return [keys.join(','),...report.rows.map(r=>keys.map(k=>r[k]).join(','))].join('\r\n');}
