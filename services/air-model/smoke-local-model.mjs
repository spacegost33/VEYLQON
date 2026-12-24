// Synthetic, real model checks through the existing AIR conversation and
// Agent stream handlers. No production database, accounts or device actions.
import {makeAirAnswerStream} from '../../server/products/ai/air-answer-stream.js';
import {makeAgentStream} from '../../server/products/ai/air-agent.js';
import {readAirLines} from '../../apps/health-mobile/src/air-stream.mjs';

const quickOnly=process.argv.slice(2).length===1&&process.argv[2]==='--quick-only';
if(process.argv.length>2&&!quickOnly){console.error('Usage: node services/air-model/smoke-local-model.mjs [--quick-only]');process.exit(1)}
const secret=process.env.VEYLQON_AIR_API_KEY,model=process.env.VEYLQON_AIR_MODEL;
if(!/^[\x21-\x7e]{32,512}$/.test(secret||'')||!/^[a-zA-Z0-9_.:/-]{1,120}$/.test(model||'')||/:cloud$/i.test(model)){
 console.error('Set the private gateway key and installed model alias first.');process.exit(1);
}
const config={endpoint:'http://127.0.0.1:8788/v1/chat/completions',key:secret,model};
let calls=0;
// Smoke-test only: the real AIR server route checks HTTPS in live configuration.
const fetcher=(url,opts)=>{
 if(url!==config.endpoint)throw Error('Unexpected local destination');
 calls++;return fetch(url,opts);
};
async function measure(name,run){
 const start=performance.now();
 let first=null,end,reply='';
 for await(const line of readAirLines(run(),{maxBytes:65536,maxLine:16384})){
  if(!line)continue;
  const event=JSON.parse(line);
  if(event.type==='error')throw Error(name+' failed after '+Math.round(performance.now()-start)+' ms: '+event.message);
  if(event.type==='delta'){
   first??=performance.now()-start;reply+=event.text;
  }
  if(event.type==='done')end=event;
 }
 if(!end)throw Error(name+' did not complete');
 return {name,firstVisibleTextMs:first===null?null:Math.round(first),completeMs:Math.round(performance.now()-start),reply:reply||end.reply,artifact:end.artifact};
}
async function gatewayTiny(){
 // Separate minimal protocol check to tell a slow host from a broken
 // transport even if the real AIR prompt exceeds its device deadline.
 const start=performance.now();
 const response=await fetcher(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+config.key},
  body:JSON.stringify({model,messages:[{role:'system',content:'Reply only OK.'},{role:'user',content:'Hi.'}],max_tokens:32,stream:true}),signal:AbortSignal.timeout(35000)});
 let first=null,answer='',done=false;
 if(!response.ok)throw Error('Minimal gateway request failed: '+response.status);
 for await(const line of readAirLines(response.body)){
  if(!line||!line.startsWith('data:'))continue;
  const raw=line.slice(5).trim();
  if(raw==='[DONE]'){done=true;break}
  const frame=JSON.parse(raw);if(frame.error)break;
  const content=frame.choices?.[0]?.delta?.content;
  if(typeof content==='string'&&content){first??=performance.now()-start;answer+=content}
 }
 const result={name:'Minimal gateway protocol probe',firstVisibleTextMs:first===null?null:Math.round(first),completeMs:Math.round(performance.now()-start),reply:answer,completed:done};
 console.log(JSON.stringify(result,null,2));
 if(!done||!answer.trim())throw Error('Minimal gateway reply incomplete');
}
try{
 // Check auth before model inference. Prompt is synthetic and known safe.
 const denied=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'system',content:'Answer.'},{role:'user',content:'Hello.'}]})});
 if(denied.status!==401)throw Error('Gateway did not reject missing authentication');
 await gatewayTiny();
 const ordinary=await measure('Ordinary AIR answer',()=>makeAirAnswerStream({config,language:'en',text:'In one short sentence, explain why the sky appears blue.',fetcher}));
 if(typeof ordinary.reply!=='string'||!ordinary.reply.trim()||ordinary.firstVisibleTextMs===null)throw Error('No visible ordinary model answer');
 console.log(JSON.stringify(ordinary,null,2));
 const warm=await measure('Second AIR answer',()=>makeAirAnswerStream({config,language:'en',text:'In one short sentence, explain how a solar panel makes electricity.',fetcher}));
 if(typeof warm.reply!=='string'||!warm.reply.trim()||warm.firstVisibleTextMs===null)throw Error('No visible second model answer');
 console.log(JSON.stringify(warm,null,2));
 if(!quickOnly){
  const agent=await measure('AIR code draft',()=>makeAgentStream({config,language:'en',text:'Draft a two-line Python function square(x) that returns x * x. Do not run it.',fetcher}));
  if(agent.artifact?.language!=='python'||!/^\s*def\s+square\s*\(/m.test(agent.artifact.content))throw Error('Model did not return the expected Python draft');
  console.log(JSON.stringify(agent,null,2));
 }
 if(calls<(quickOnly?3:4))throw Error('Expected actual model requests');
 console.log(quickOnly?'Synthetic quick-answer AIR smoke passed; code/Agent path deliberately not tested.':'Synthetic local AIR smoke passed. Model drafts were not executed.');
}catch(error){
 console.error(error instanceof Error?error.message:'Synthetic smoke failed');process.exitCode=1;
}
