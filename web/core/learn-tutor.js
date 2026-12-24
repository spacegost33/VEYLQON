// A small shared self-study engine. It does not infer answers from titles or
// send learning/account records to a model. Source links are user-saved references.
import {choicesFor,checkChoice,evidenceRank,lines} from './academic-model.js';
export const tutorLanguages=Object.freeze(['English','Kannada','Hindi','English + Kannada']);
export const tutorModes=Object.freeze(['Explain simply','Exam-ready answer','Quiz me','Review my answer']);
export const tutorMarks=Object.freeze([2,5,8,10,15]);
const modeRules=Object.freeze({
 'Explain simply':'Explain one idea at a time in easy words. Start with the direct answer, give an intuitive example or analogy, then one short recap or check question.',
 'Exam-ready answer':'Use a definition, clear memorable numbered points, a small example or diagram description where relevant, and a concise conclusion. Respect the requested marks and do not pad or guarantee scores.',
 'Quiz me':'Ask one relevant practice question at a time, wait for the learner to attempt it before revealing the answer. On a follow-up attempt, explain mistakes gently and then ask one next question.',
 'Review my answer':'Review the learner’s attempt constructively, explain missing or incorrect points, and suggest a clearer corrected answer. Do not give an official grade; use a provisional practice assessment only.'
});
export function studyModules(questions,subject=''){
 return [...new Set(questions.filter(q=>q&&!q.deleted&&(!subject||q.subject===subject)).map(q=>String(q.module||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
}
export function tutorQuestions(questions,papers,{subject='',module='',limit=20}={}){
 const filtered=questions.filter(q=>q&&!q.deleted&&typeof q.title==='string'&&q.title.trim()&&(!subject||q.subject===subject)&&(!module||String(q.module||'').trim()===module));
 // Frequency only from saved, exact question matches. No exam probability.
 return evidenceRank(filtered,papers.filter(p=>p&&!p.deleted)).sort((a,b)=>Number(!!a.mastered)-Number(!!b.mastered)||b.score-a.score||a.title.localeCompare(b.title)).slice(0,Math.max(1,Math.min(100,Number(limit)||20)));
}
export function canPractice(q){
 if(!q)return false;
 if(q.format==='MCQ')return choicesFor(q).length===4&&new Set(choicesFor(q).map(x=>x.toLowerCase())).size===4&&Number.isInteger(q.correctOption)&&q.correctOption>=1&&q.correctOption<=4;
 return typeof q.answer==='string'&&!!q.answer.trim();
}
export function startTutorPractice(questions,limit=5){
 const items=questions.filter(canPractice).slice(0,Math.max(1,Math.min(20,Number(limit)||5)));
 return {items,index:0,revealed:false,choice:null,review:[]};
}
export function revealTutorAnswer(session,choice=null){
 const q=session?.items[session.index];
 if(!q||session.revealed)return session;
 if(q.format==='MCQ'&&(!Number.isInteger(choice)||choice<0||choice>3))return session;
 return {...session,revealed:true,choice};
}
export function finishTutorAnswer(session,remembered){
 const q=session?.items[session.index];
 if(!q||!session.revealed)return session;
 const correct=q.format==='MCQ'?checkChoice(q,session.choice):remembered===true;
 return {...session,index:session.index+1,revealed:false,choice:null,review:[...session.review,{id:q.id,title:q.title,correct,type:q.format==='MCQ'?'MCQ':'Self-review'}]};
}
export function tutorRecap(session){const rows=session?.review||[];return {completed:rows.length,correct:rows.filter(r=>r.correct).length,weak:rows.filter(r=>!r.correct),total:session?.items?.length||0};}
export function savedAnswerSteps(q){
 // Preserve every actual saved sentence; never generate a replacement offline.
 const saved=typeof q?.answer==='string'?q.answer.trim():'';
 return saved?lines(saved):[];
}
export function tutorDraftFor(q,subject=''){
 if(!q||typeof q.title!=='string'||!q.title.trim())return '';
 // Only visible draft text; user can edit/remove it before sending.
 return [subject&&'Subject: '+subject,q.module&&'Module: '+q.module,'Question: '+q.title].filter(Boolean).join('\n').slice(0,4000);
}
export function prepareTutorRequest({text,language='English',mode='Explain simply',marks=10,previous=null}={}){
 const question=typeof text==='string'?text.trim():'';
 if(!question||question.length>4000)throw Error('Enter a question between 1 and 4,000 characters.');
 if(!tutorLanguages.includes(language)||!tutorModes.includes(mode)||!tutorMarks.includes(marks))throw Error('Choose a valid tutor language, mode and marks.');
 const current='Be AIR, a friendly AI study tutor. Use '+language+'. '+modeRules[mode]+(mode==='Exam-ready answer'?' Target '+marks+' marks.':'')+' Distinguish known facts from uncertainty. Do not invent source references, syllabus coverage, past-paper appearances or exam predictions. If needed, ask for the actual syllabus/question.\nLearner: '+question;
 let messages=[];
 // An explicit follow-up includes a bounded previous exact question and
 // answer. No hidden records, longer history, or implicit consent.
 if(previous){
  if(typeof previous.question!=='string'||!previous.question.trim()||typeof previous.reply!=='string'||!previous.reply.trim())throw Error('No previous exchange to include.');
  messages=[{role:'user',content:previous.question.trim().slice(0,2500)},{role:'assistant',content:previous.reply.trim().slice(0,2500)}];
 }
 messages.push({role:'user',content:current});
 // The supplied metadata and context are visible in the exact review.
 return {provider:'veylqon',mode:'Study',consent:true,messages};
}
export function tutorRequestReview(request){
 return request.messages.map(m=>(m.role==='assistant'?'Previous AIR reply':'Learner prompt')+':\n'+m.content).join('\n\n');
}
export function tutorReply(result){
 if(typeof result?.reply!=='string'||!result.reply.trim()||result.reply.length>8000)throw Error('No tutor answer received. Saved revision is still available.');
 return result.reply.trim();
}
