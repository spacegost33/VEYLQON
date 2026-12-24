import {readAirLines} from '../../../apps/health-mobile/src/air-stream.mjs';
import {assert} from '../../core/util.js';

// Only the authenticated, quota-enforced server dispatch passes this binding.
// Never fall back to a public endpoint or forward cookies/session/user IDs.
export const pythonAirSelected=()=>process.env.VEYLQON_AIR_AGENT_ENGINE==='python';
export function pythonAirAvailable(ctx){
 return pythonAirSelected()&&process.env.VEYLQON_AIR_BACKEND==='cloudflare'&&typeof ctx?.airPython?.fetch==='function'&&/^[0-9a-f]{64}$/.test(process.env.VEYLQON_AIR_PYTHON_SECRET||'');
}
export function pythonAirClient(ctx){
 if(!pythonAirSelected())return null;
 assert(pythonAirAvailable(ctx),'AIR hosted service is not configured',503);
 const binding=ctx.airPython,secret=process.env.VEYLQON_AIR_PYTHON_SECRET;
 return (path,data,signal)=>{
  if(!['answer','agent','plan'].includes(path))throw Error('Invalid private service route');
  return binding.fetch(new Request('https://air-python.internal/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-AIR-Internal':secret},body:JSON.stringify(data),signal}));
 };
}
export async function readPythonAirResult(response,signal){
 if(!response.ok||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||''))throw Error('AIR hosted service unavailable');
 let raw='';for await(const line of readAirLines(response.body,{signal,maxBytes:32768,maxLine:32768}))raw+=line;
 return JSON.parse(raw);
}
