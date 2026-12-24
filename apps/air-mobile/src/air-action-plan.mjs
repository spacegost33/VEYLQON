// A direct human request yields a local plan. A separately authorized model
// may propose typed data; it becomes an inert draft until exact user review.
// No model text, saved routine, screen text, tool result or imported plan is executed.
// Plans are memory-only, finite and single-use; no retries or rollback promises.
import {naturalRequest} from './air-natural.mjs';
import {parsePhoneCommand,phoneCommandPreview,scopeForPhoneCommand} from './phone-controls.mjs';
import {healthReview} from './standalone-model.mjs';
import {lifeTaskCommand,localAgentTool,calculate,convert} from './agent-tools.mjs';
import {validateSuggestedDraft} from './air-plan-schema.mjs';
import {localAirTime,stripAirWake} from '../../health-mobile/src/air-language.mjs';

const issued=new WeakSet();
const consumed=new WeakSet();
export const PLAN_EXAMPLE='calculate 12 times 7 then show my Life OS tasks then set a timer for five minutes';
const unsafe=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const action=/^(?:(?:can|could|would) you (?:please )?|please |i (?:want (?:you )?to|would like to) )*(?:calculate|compute|convert|show|list|read|what (?:are|is|time)|what's|tell me|create|add|make|open|launch|set|start|record|finish|stop|pause|resume|next|skip|previous|play|wake me)\b/i;
const explicit=/^(?:(?:run|plan) (?:a )?)?workflow(?:\s*:\s*|\s+)/i;
const payload=/^(?:(?:please|could you|can you|would you)\s+)*(?:text\b|(?:send|draft|compose|write)\s+(?:an?\s+)?(?:veylqon\s+)?(?:sms|text\s+message|message)\b)/i;
const uncertain=/^(?:(?:please|can you|could you|would you)\s+)*(?:no\b|not\b|never\b|don['’]?t\b|do not\b|maybe\b|if\b|unless\b|should i\b|what if\b)/i;
const titlePattern=/^(?:(?:please|could you|can you|would you)\s+)*(?:add|create|make)\s+(?:a\s+)?(?:veylqon\s+)?(?:life\s+os\s+)?task\s+(?:titled|called|named|:)\s+/i;

// Delimiters inside double quotes are literal task-title text, not commands.
function splitSteps(text){
 const steps=[];let start=0,quoted=false;
 for(let i=0;i<text.length;i++){
  if(text[i]==='"'){quoted=!quoted;continue}
  if(quoted)continue;
  const tail=text.slice(i);
  const m=/^(?:\s*;\s*|(?:\s*,\s*|\s+)(?:and\s+then|then)\s+|(?:\s*,\s*|\s+)and\s+(?=(?:please\s+)?(?:calculate|compute|convert|show|list|read|create|add|make|open|launch|set|start|record|finish|stop|pause|resume|next|skip|previous|play|send|delete|buy|pay|don['’]?t|do not|never|if)\b))/i.exec(tail);
  if(!m)continue;
  steps.push(text.slice(start,i).trim());i+=m[0].length-1;start=i+1;
 }
 steps.push(text.slice(start).trim());
 return {steps,quoted};
}
const invalid=error=>({error});
const freezeStep=step=>Object.freeze({...step,...(step.command?{command:Object.freeze({...step.command})}:{})});
function parseStep(part,{last=false}={}){
 if(!part||part.length>600||unsafe.test(part)||uncertain.test(part)||payload.test(part))return invalid('Use explicit supported commands; messages, negation and conditional requests are not supported in a workflow.');
 const title=titlePattern.exec(part);
 if(title){
  // A final step has an unambiguous title boundary even in speech. For
  // intermediate title payloads, say "end title" or type double quotes.
  const tail=part.slice(title[0].length);
  const literal=tail.match(/^"([^"]{1,180})"\s*[.!]?$/u)?.[1]??tail.match(/^([^"]{1,180}?)\s+end title[.!]?$/iu)?.[1]??(last&&!tail.includes('"')?tail:null);
  if(!literal||literal.length>180||!literal.trim()||literal!==literal.trim()||unsafe.test(literal))return invalid('For a task before another workflow step, say “end title” or put its exact title in double quotes.');
  return {kind:'task-create',scope:'lifeWrite',label:'Create Life OS task',detail:'Title: '+literal+' · Medium priority · Planned · No due date',title:literal};
 }
 const normalized=naturalRequest(part);
 if(normalized.kind!=='command')return invalid('A workflow step is ambiguous or unsupported. Ask AIR for that action separately.');
 // The parser can accept polite wrappers but they are stripped only from the
 // command itself, after quoted payloads were handled above.
 const raw=normalized.text.replace(/^(?:can|could|would) you (?:please )?/i,'').replace(/^i (?:want (?:you )?to|would like to) /i,'');
 if(localAirTime(raw))return {kind:'time',scope:null,label:'Read current time',detail:'On-device clock'};
 const calculation=localAgentTool(raw);
 if(calculation){
  if(calculation.kind==='calculation'&&!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[-+]?\d+)?$/i.test(calculation.reply))return invalid('A calculation in this workflow is invalid.');
  return {kind:'calculation',scope:null,label:calculation.kind==='conversion'?'Convert units':'Calculate',detail:raw,answer:calculation.reply};
 }
 const task=lifeTaskCommand(raw);
 if(task?.kind==='list')return {kind:'task-list',scope:'lifeRead',label:'Show pending Life OS tasks',detail:'Read up to 12 tasks from your account. No model upload.'};
 if(task)return invalid('Use a quoted title for a task creation step.');
 const health=healthReview(raw);
 if(health)return {kind:'health',scope:'health',handoff:true,label:health.label,detail:'Open Health for review. AIR does not change the workout.',review:health.review};
 const command=parsePhoneCommand(raw);
 if(command&&['alarm','timer','launch','media','musicSearch','volume','website','mapSearch'].includes(command.type)){
  const preview=phoneCommandPreview(command);
  return {kind:'device',scope:scopeForPhoneCommand(command),handoff:!['media','volume'].includes(command.type),label:preview.title,detail:(command.type==='media'?'Request '+command.action+' from Android media player':preview.detail)+(!['media','volume'].includes(command.type)?' · Android handoff; completion not verified':command.type==='volume'?' · Actual volume read back':' · Delivery requested, not verified'),command};
 }
 return invalid('This workflow contains an unsupported or ambiguous action. Nothing was executed.');
}
export function buildActionPlan(raw){
 if(typeof raw!=='string')return null;
 const text=stripAirWake(raw);
 const prefix=explicit.exec(text);
 // An ordinary message's body may contain "then"; keep its entire private
 // payload in the existing separate review instead of interpreting it.
 if(!prefix&&payload.test(text))return null;
 if(!prefix&&['musicSearch','webSearch','mapSearch','website'].includes(parsePhoneCommand(text)?.type))return null;
 const content=prefix?text.slice(prefix[0].length):text;
 // A plain 'and' in an unquoted single task title belongs to that title.
 if(!prefix&&titlePattern.test(content)&&!/\bthen\b|;/i.test(content)&&!content.includes('"'))return null;
 if(!prefix&&!action.test(content))return null;
 const split=splitSteps(content);
 if(!prefix&&split.steps.length<2)return null;
 if(raw.length>1200||unsafe.test(raw)||split.quoted||split.steps.length<2||split.steps.length>5)return invalid('Use two to five clear steps joined by “then”, with clear task title boundaries.');
 const steps=[];
 for(const part of split.steps){
  const s=parseStep(part,{last:steps.length===split.steps.length-1});
  if(s.error)return invalid(s.error);
  if(s.handoff&&steps.length!==split.steps.length-1)return invalid('Place the app, alarm, timer or Health handoff last; Android may switch apps and end the workflow.');
  steps.push(freezeStep(s));
 }
 const plan=Object.freeze({steps:Object.freeze(steps)});
 issued.add(plan);return {plan};
}
// Strict typed data mapping only. Never use naturalRequest/parsePhoneCommand
// on model text. The minted plan still requires separate exact review.
export function buildSuggestedActionPlan(draft,{modelConsent=false}={}){
 if(modelConsent!==true)return invalid('Confirm the model workflow draft request first.');
 let checked;
 try{checked=validateSuggestedDraft(draft)}catch{return invalid('The model suggestion was not a safe supported workflow. Nothing was executed.')}
 if(checked.kind!=='draft')return invalid('No executable workflow was proposed.');
 const steps=checked.steps.map(s=>{
  if(s.kind==='time')return freezeStep({kind:'time',scope:null,label:'Read current time',detail:'On-device clock'});
  if(s.kind==='calculate')return freezeStep({kind:'calculation',scope:null,label:'Calculate',detail:s.expression,answer:String(calculate(s.expression))});
  if(s.kind==='convert'){const result=convert(s.value,s.from,s.to);return freezeStep({kind:'calculation',scope:null,label:'Convert units',detail:s.value+' '+s.from+' to '+s.to,answer:result.value+' '+result.unit})}
  if(s.kind==='task-list')return freezeStep({kind:'task-list',scope:'lifeRead',label:'Show pending Life OS tasks',detail:'Read up to 12 tasks from your account. No model upload.'});
  if(s.kind==='task-create')return freezeStep({kind:'task-create',scope:'lifeWrite',label:'Create Life OS task',detail:'Title: '+s.title+' · Medium priority · Planned · No due date',title:s.title});
  if(s.kind==='health'){
   const [sport,phase]=s.review.split('.');
   return freezeStep({kind:'health',scope:'health',handoff:true,label:phase?phase[0].toUpperCase()+phase.slice(1)+' '+sport+' review':'Open VEYLQON Health',detail:'Open Health for review. AIR does not change the workout.',review:s.review});
  }
  // Canonical schema has already rejected all unsupported commands and extra
  // properties; use only explicit typed fields, never a model-provided label.
  const command=s.kind==='alarm'?{type:'alarm',hour:s.hour,minute:s.minute}:s.kind==='timer'?{type:'timer',seconds:s.seconds}:s.kind==='launch'?{type:'launch',app:s.app}:s.kind==='musicSearch'?{type:'musicSearch',query:s.query,player:s.player}:s.kind==='volume'?{type:'volume',percent:s.percent}:{type:'media',action:s.action};
  const preview=phoneCommandPreview(command);
  return freezeStep({kind:'device',scope:scopeForPhoneCommand(command),handoff:!['media','volume'].includes(command.type),label:preview.title,detail:(command.type==='media'?'Request '+command.action+' from Android media player':preview.detail)+(!['media','volume'].includes(command.type)?' · Android handoff; completion not verified':command.type==='volume'?' · Actual volume read back':' · Delivery requested, not verified'),command});
 });
 const plan=Object.freeze({source:'model-suggestion',steps:Object.freeze(steps)});
 issued.add(plan);return {plan};
}
export const actionPlanPreview=plan=>issued.has(plan)?plan.steps.map((s,i)=>(i+1)+'. '+s.label+'\n'+s.detail).join('\n\n'):'';
const readable=Object.freeze({lifeRead:'Life OS read',lifeWrite:'Life OS task creation',health:'Health connection',alarm:'Alarms and timers',media:'Music controls',launch:'Open named apps',volume:'Media volume',browser:'Web and Maps handoffs'});
export async function checkActionPlan(plan,{live,hasScope}={}){
 if(!issued.has(plan)||consumed.has(plan))return {ok:false,message:'This workflow is no longer available. Make a fresh request.'};
 if(typeof live!=='function'||typeof hasScope!=='function'||!live())return {ok:false,message:'Workflow cancelled or account changed.'};
 for(const scope of new Set(plan.steps.map(s=>s.scope).filter(Boolean))){
  let allowed=false;
  try{allowed=await hasScope(scope)}catch{}
  if(!live())return {ok:false,message:'Workflow cancelled or account changed.'};
  if(allowed!==true)return {ok:false,message:'Enable '+readable[scope]+' in AIR settings before running this workflow. No steps were executed.'};
 }
 return {ok:true};
}
// Every adapter is fixed by the caller. A returned string is displayed only,
// never evaluated or used as another command. No action is retried.
export async function executeActionPlan(plan,{confirmed,live,hasScope,perform,onProgress=()=>{}}={}){
 if(confirmed!==true||!issued.has(plan)||consumed.has(plan)||typeof perform!=='function')throw Error('Review and confirm a fresh workflow first.');
 const entries=plan.steps.map(s=>({label:s.label,detail:s.detail,status:'pending'}));
 const publish=(status,message)=>{const value={status,message,entries:entries.map(e=>({...e}))};onProgress(value);return value;};
 const skip=(i,status,detail)=>{for(let j=i;j<entries.length;j++)if(entries[j].status==='pending')entries[j].status='skipped';return publish(status,detail)};
 // Single-use as soon as an approved run is attempted. Validate every
 // permission after the dialog, before any operation.
 const pendingCheck=checkActionPlan(plan,{live,hasScope});
 consumed.add(plan);
 const preflight=await pendingCheck;
 if(!preflight.ok)return skip(0,'blocked',preflight.message);
 publish('running','Workflow started.');
 for(let i=0;i<plan.steps.length;i++){
  const s=plan.steps[i],e=entries[i];
  if(!live())return skip(i,'stopped','Workflow stopped. Completed steps are not reversed.');
  let allowed=true;
  if(s.scope)try{allowed=await hasScope(s.scope)===true}catch{allowed=false}
  if(!live()||!allowed){return skip(i,'stopped',!allowed?'Permission changed; remaining steps were not executed.':'Workflow stopped. Completed steps are not reversed.')}
  e.status='running';publish('running','Step '+(i+1)+' of '+plan.steps.length);
  // Cancellation or account revocation occurring in between progress and
  // adapter entry must not initiate the step.
  if(!live()){e.status='skipped';return skip(i+1,'stopped','Workflow stopped before the next operation.')}
  try{
   const outcome=await perform(s);
   if(!outcome||typeof outcome.detail!=='string'||outcome.ok!==true){
    e.status=outcome?.uncertain?'uncertain':'failed';
    e.result=String(outcome?.detail||'No verified result.').slice(0,2400);
    return skip(i+1,'stopped','A step could not be confirmed. No automatic retry; remaining steps were not executed.');
   }
   e.status=s.handoff?'handed-off':s.kind==='device'?'requested':'done';e.result=outcome.detail.slice(0,2400);
   if(!live())return skip(i+1,'stopped','Workflow stopped after the last requested operation. Check any Android handoff or task status before repeating.');
  }catch(error){
   e.status=error?.notSent===true?'failed':s.scope==='lifeWrite'||s.handoff?'uncertain':'failed';
   e.result=e.status==='uncertain'?'The result is uncertain. Check the destination before trying again.':'Step unavailable or cancelled.';
   return skip(i+1,'stopped','Workflow stopped. No automatic retry; remaining steps were not executed.');
  }
 }
 return publish('complete','Workflow finished. Android handoffs are requests, not verified outcomes.');
}
