// Server-side model connection; only the deployment operator may set this origin.
import {isIP} from 'node:net';
export function veylqonModelConfig(env=process.env){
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
 if(env.VEYLQON_AIR_AGENT_MODEL===undefined||env.VEYLQON_AIR_AGENT_MODEL==='')return veylqonModelConfig(env);
 return veylqonModelConfig({...env,VEYLQON_AIR_MODEL:env.VEYLQON_AIR_AGENT_MODEL});
}

export function veylqonExecutionConfig(env=process.env){
 if(env.VEYLQON_AIR_EXECUTION_ENABLED!=='true')return null;
 const cfg=veylqonModelConfig(env);
 return cfg?{endpoint:new URL('/v1/air/sandbox/python',cfg.endpoint).href,key:cfg.key}:null;
}
