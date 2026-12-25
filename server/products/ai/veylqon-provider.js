// Server-side model connection; only the deployment operator may set this origin.
import {isIP} from 'node:net';
// Hosted bridge is opt-in and cannot select an arbitrary third-party API.
// R2 artifact storage is deliberately independent from inference.
const CLOUD_MODELS=new Set(['@cf/zai-org/glm-4.7-flash','@cf/qwen/qwen3.8-27b']);
function cloudModelConfig(env,advanced=false){
 const account=env.VEYLQON_AIR_CF_ACCOUNT_ID,key=env.VEYLQON_AIR_CF_TOKEN;
 const model=advanced?(env.VEYLQON_AIR_CF_AGENT_MODEL||env.VEYLQON_AIR_CF_MODEL):env.VEYLQON_AIR_CF_MODEL;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||typeof key!=='string'||!/^[\x21-\x7e]{32,512}$/.test(key)||!CLOUD_MODELS.has(model))return null;
 return {endpoint:'https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/v1/chat/completions',key,model,backend:'cloudflare'};
}
export function veylqonModelConfig(env=process.env){
 if(env.VEYLQON_AIR_BACKEND==='cloudflare')return cloudModelConfig(env);
 if(env.VEYLQON_AIR_BACKEND!==undefined&&env.VEYLQON_AIR_BACKEND!==''&&env.VEYLQON_AIR_BACKEND!=='private')return null;
 const origin=env.VEYLQON_AIR_MODEL_ORIGIN,key=env.VEYLQON_AIR_API_KEY,model=env.VEYLQON_AIR_MODEL;
 if(typeof origin!=='string'||typeof key!=='string'||typeof model!=='string'||!/^[\x21-\x7e]{32,512}$/.test(key)||!/^[a-zA-Z0-9_.:/-]{1,120}$/.test(model)||/:cloud$/i.test(model))return null;
 try{
  const url=new URL(origin),host=url.hostname;
  if(url.protocol!=='https:'||url.port||url.pathname!=='/'||url.username||url.password||url.search||url.hash||isIP(host)||host.includes(':')||!host.includes('.')||/^(?:localhost|.*\.(?:localhost|local|internal|test|invalid|onion))$/i.test(host))return null;
  if(origin!==url.origin&&origin!==url.origin+'/')return null;
  return {endpoint:url.origin+'/v1/chat/completions',key,model};
 }catch{return null}
}

// Both the Worker and private gateway must list the same optional advanced
// model. An invalid explicit override does not silently fall back.
export function veylqonAgentModelConfig(env=process.env){
 if(env.VEYLQON_AIR_BACKEND==='cloudflare')return cloudModelConfig(env,true);
 if(env.VEYLQON_AIR_AGENT_MODEL===undefined||env.VEYLQON_AIR_AGENT_MODEL==='')return veylqonModelConfig(env);
 return veylqonModelConfig({...env,VEYLQON_AIR_MODEL:env.VEYLQON_AIR_AGENT_MODEL});
}

export function veylqonExecutionConfig(env=process.env){
 if(env.VEYLQON_AIR_EXECUTION_ENABLED!=='true')return null;
 const cfg=veylqonModelConfig(env);
 return cfg&&cfg.backend!=='cloudflare'?{endpoint:new URL('/v1/air/sandbox/python',cfg.endpoint).href,key:cfg.key}:null;
}

// Bound managed inference to a modest trial. A request may make up to three
// provider calls. This limits requests, not exact charges: use the Cloudflare
// account's free tier/billing controls too. No user body selects a model.
export function managedAirQuota(env=process.env){
 if(env.VEYLQON_AIR_BACKEND!=='cloudflare')return null;
 const read=(v,d,max)=>v===undefined||v===''?d:/^[1-9][0-9]{0,3}$/.test(v)&&Number(v)<=max?Number(v):0;
 return {global:read(env.VEYLQON_AIR_CF_DAILY_REQUESTS,60,1000),perUser:read(env.VEYLQON_AIR_CF_USER_DAILY_REQUESTS,15,100)};
}

// Do not request provider-side tool execution or opt-in storage. Qwen's
// documented low reasoning level reduces wait on the bounded voice route;
// JSON remains validated locally irrespective of provider formatting support.
export function cloudRequestOptions(config,{json=false}={}){
 if(config?.backend!=='cloudflare')return {};
 return {store:false,tool_choice:'none',...(config.model==='@cf/qwen/qwen3.8-27b'?{reasoning_effort:'low'}:config.model==='@cf/zai-org/glm-4.7-flash'?{chat_template_kwargs:{enable_thinking:false}}:{}),...(json?{response_format:{type:'json_object'}}:{})};
}
