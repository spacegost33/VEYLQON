import {el,box,row,card,btn,h2,muted,notice,select,textarea,page,link} from '../../core/ui.js';
import {choicesFor,checkChoice} from '../../core/academic-model.js';
import {tutorLanguages,tutorModes,tutorMarks,studyModules,tutorQuestions,canPractice,startTutorPractice,revealTutorAnswer,finishTutorAnswer,tutorRecap,savedAnswerSteps,tutorDraftFor,prepareTutorRequest,tutorRequestReview,tutorReply} from '../../core/learn-tutor.js';

const populate=(node,...items)=>node.replaceChildren(...items.flat().filter(x=>x!==null&&x!==undefined&&x!==false));
export function studyTutor(c){
 const questions=c.get('nl.questions'),papers=c.get('nl.papers'),subjects=c.get('nl.subjects');
 const subject=select('Subject',[{label:'All subjects',value:''},...subjects.map(s=>({label:s.title,value:s.id}))],'');
 const module=select('Module',[{label:'All modules',value:''}],'');
 const po=c.get('nl.profile')[0]?.language;
 const language=select('Explanation language',tutorLanguages,tutorLanguages.includes(po)?po:'English');
 const mode=select('Approach',tutorModes,'Explain simply');
 const marks=select('Target marks (not a predicted score)',tutorMarks.map(String),'10');
 const question=textarea('Study question');
 question.input.maxLength=4000;
 const local=box(),quiz=box(),saved=box(),answer=box(),review=box(),status=muted('Model connection not checked.');
 const followup=el('input',{type:'checkbox',checked:false,disabled:true});
 const checkLabel=el('label',{class:'row'},followup,muted('Include up to 2,500 characters each of the previous question and response'));
 let exchange=null,session=null,chosen=null,step=0,preview=null,active=true,busy=false,ranked=[];
 c.cleanup?.(()=>{active=false;exchange=null;preview=null;session=null;});
 const forgetReview=()=>{preview=null;populate(review);};
 const source=(title,url)=>{
  try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password?link(title,u.href):null;}catch{return null;}
 };
 const subjectName=id=>subjects.find(s=>s.id===id)?.title||'';
 function draft(q){question.input.value=tutorDraftFor(q,subjectName(q.subject));mode.input.value='Exam-ready answer';marks.input.value=String(tutorMarks.includes(q.marks)?q.marks:10);marks.node.hidden=false;followup.checked=false;forgetReview();question.input.focus();}
 function paintSaved(){
  if(!chosen){populate(saved);return;}
  const q=ranked.find(x=>x.id===chosen);if(!q){chosen=null;populate(saved);return;}
  const steps=savedAnswerSteps(q);
  populate(saved,h2(q.title),muted(q.marks+' marks · '+q.frequency+' matching saved paper(s) · user-saved reference'),
  ...(steps.length?[muted('Point '+(step+1)+' / '+steps.length),el('p',{class:'pre'},steps[step]),row(btn('Previous point',()=>{step=Math.max(0,step-1);paintSaved();}),btn('Next point',()=>{step=Math.min(steps.length-1,step+1);paintSaved();}))]:[notice('No written answer saved. Add your reference answer or prepare an online explanation.')]),
  source('Question source',q.source),...q.matched.slice(0,5).map(p=>row(muted(p.title+' · '+p.year),source('Saved paper',p.source))),btn('Prepare online explanation',()=>draft(q),'primary'));
 }
 function paintQuiz(){
  if(!session){populate(quiz);return;}
  const q=session.items[session.index],recap=tutorRecap(session);
  if(!q){
   populate(quiz,h2('Recall complete'),muted(recap.correct+' / '+recap.total+' remembered or correct. MCQ keys are saved, written answers self-reviewed. This quick session is not saved.'),
    ...recap.weak.map(r=>btn('Revise: '+r.title,()=>{chosen=r.id;step=0;session=null;paintQuiz();paintSaved();},'small')),
    row(btn('Try again',()=>{session=startTutorPractice(ranked);paintQuiz();},'primary'),btn('Recorded Practice studio',()=>c.go('learn','practice'))),btn('Close recall',()=>{session=null;paintQuiz();},'small'));return;
  }
  populate(quiz,h2('Recall '+(session.index+1)+' / '+session.items.length),muted(q.module||'General'),el('p',{},q.title),
   ...(q.format==='MCQ'?choicesFor(q).map((v,i)=>el('button',{type:'button',class:'btn',disabled:session.revealed,onClick:()=>{session=revealTutorAnswer(session,i);paintQuiz();}},v)):[muted('Try saying or writing your answer before revealing this reference.'),el('button',{type:'button',class:'btn primary',disabled:session.revealed,onClick:()=>{session=revealTutorAnswer(session);paintQuiz();}},'Show reference answer')]),
   ...(session.revealed?[q.format==='MCQ'?notice(checkChoice(q,session.choice)?'Correct!':'Saved key: '+choicesFor(q)[q.correctOption-1]):null,el('p',{class:'pre'},q.answer||''),source('Saved reference',q.source),q.format==='MCQ'?btn('Next question',()=>{session=finishTutorAnswer(session);paintQuiz();},'primary'):row(btn('I remembered it',()=>{session=finishTutorAnswer(session,true);paintQuiz();},'primary'),btn('Needs revision',()=>{session=finishTutorAnswer(session,false);paintQuiz();}))]:[]),
   btn('Close recall',()=>{session=null;paintQuiz();},'small'));
 }
 function paintLocal(){
  ranked=tutorQuestions(questions,papers,{subject:subject.input.value,module:module.input.value,limit:50});
  populate(local,muted(ranked.length+' saved questions · unmastered first, then evidence and marks. Not a forecast.'),
   el('button',{class:'btn primary',type:'button',disabled:!ranked.some(canPractice),onClick:()=>{session=startTutorPractice(ranked);paintQuiz();}},'Start 5-question recall'),
   ...ranked.slice(0,12).map(q=>btn(q.title+' · '+q.marks+'m',()=>{chosen=q.id;step=0;paintSaved();},'small')),
   ranked.length>12?muted('Filter by subject or module to see more questions.'):null,
   !ranked.length?btn('Manage question bank',()=>c.go('learn','exams')):null);
  chosen=null;session=null;paintQuiz();paintSaved();
 }
 function resetModules(){const values=studyModules(questions,subject.input.value);module.input.replaceChildren(el('option',{value:''},'All modules'),...values.map(v=>el('option',{value:v},v)));paintLocal();}
 subject.input.onchange=resetModules;module.input.onchange=paintLocal;
 question.input.oninput=language.input.onchange=marks.input.onchange=followup.onchange=forgetReview;
 mode.input.onchange=()=>{marks.node.hidden=mode.input.value!=='Exam-ready answer';forgetReview();};
 marks.node.hidden=true;resetModules();
 function paintAnswer(){populate(answer,...(exchange?[h2('Previous question'),el('p',{class:'pre'},exchange.question),h2('AIR explanation · AI-generated'),el('p',{class:'pre'},exchange.reply),btn('Start new conversation',()=>{if(busy)return;exchange=null;followup.checked=false;followup.disabled=true;question.input.value='';forgetReview();paintAnswer();},'small')]:[]));}
 const check=btn('Check model connection',async()=>{try{const list=await c.api('/api/ai/providers');if(active)status.textContent=list.some(p=>p.id==='veylqon'&&p.chatAvailable)?'Model available at last check.':'Model not configured by operator.';}catch{if(active)status.textContent='Model connection unavailable. Saved revision is still available.';}},'small');
 const prepare=btn('Review prompt to AIR',()=>{
  if(!active||busy)return;
  const exact=prepareTutorRequest({text:question.input.value,language:language.input.value,mode:mode.input.value,marks:Number(marks.input.value),previous:followup.checked?exchange:null}),asked=question.input.value.trim();preview=exact;
  populate(review,h2('Review exactly what will be sent'),el('p',{class:'pre'},tutorRequestReview(exact)),row(btn('Send this prompt',async()=>{
   if(!active||busy||preview!==exact)return;busy=true;status.textContent='Requesting the AIR tutor…';
   try{const result=await c.api('/api/ai/chat','POST',exact),reply=tutorReply(result);if(active){exchange={question:asked,reply};if(question.input.value.trim()===asked)question.input.value='';followup.disabled=false;followup.checked=true;paintAnswer();forgetReview();status.textContent='Model response received. Check against your syllabus.';}}
   catch{if(active){forgetReview();status.textContent='The online tutor could not answer. Retry your question or use your saved revision.';}}
   finally{busy=false;}
  },'primary'),btn('Cancel',forgetReview)));
 },'primary');
 return page('AIR study tutor','Practice one idea at a time. Learn with your saved references or an optional AI tutor.',card(h2('Saved revision'),muted('Saved questions and answers already loaded in this page are available even if the connection drops. Nothing is translated or invented offline. Verify your sources.'),subject.node,module.node,local,quiz,saved),
 card(h2('Talk to AIR'),muted('Friendly AI teaching in your preferred language. Generated answers may be wrong; no official scores, fabricated citations or guaranteed exam questions. Only your exact reviewed prompt goes to the configured VEYLQON model.'),status,check,language.node,mode.node,marks.node,answer,checkLabel,question.node,prepare,review));
}
