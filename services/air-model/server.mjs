// A private local Ollama gateway. Expose only this authenticated endpoint via HTTPS.
import {createServer} from 'node:http';
import {timingSafeEqual,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {readAirLines} from '../../apps/health-mobile/src/air-stream.mjs';
const maxBytes=256*1024;
const secretOK=s=>typeof s==='string'&&/^[\x21-\x7e]{32,512}$/.test(s);
const modelOK=s=>typeof s==='string'&&/^[a-zA-Z0-9_.:/-]{1,120}$/.test(s)&&!/:cloud$/i.test(s);
function authorized(header,secret){
 const got=Buffer.from(header||''),want=Buffer.from('Bearer '+secret);
 return got.length===want.length&&timingSafeEqual(got,want);
}
async function readBody(req){
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw Object.assign(new Error('Too large'),{status:413});chunks.push(chunk);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function requestValid(b,models){
 return b&&models.has(b.model)&&(!('stream' in b)||typeof b.stream==='boolean')&&
 Array.isArray(b.messages)&&b.messages.length>=2&&b.messages.length<=21&&b.messages[0]?.role==='system'&&b.messages.at(-1)?.role==='user'&&
 b.messages.every((m,i)=>m&&typeof m.content==='string'&&m.content.trim()&&m.content.length<=64000&&(i===0||['user','assistant'].includes(m.role)))&&
 b.messages.reduce((n,m)=>n+m.content.length,0)<=68000;
}
export function createAirModelGateway({secret,model,agentModel=undefined,fetcher=fetch,pythonSandbox=null}){
 if(!secretOK(secret)||!modelOK(model)||(agentModel&&!modelOK(agentModel)))throw Error('Set a strong VEYLQON_AIR_API_KEY and a local VEYLQON_AIR_MODEL.');
 const allowedModels=new Set([model,...(agentModel?[agentModel]:[])]);
 let active=0;
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.setHeader('X-Content-Type-Options','nosniff');
  const reply=(status,body)=>{if(!res.destroyed){res.statusCode=status;res.end(JSON.stringify(body));}};
  const execution=req.url==='/v1/air/sandbox/python';
  if(req.method!=='POST'||(!execution&&req.url!=='/v1/chat/completions'))return reply(404,{error:'Not found'});
  if(!authorized(req.headers.authorization,secret))return reply(401,{error:'Unauthorized'});
  if(execution&&typeof pythonSandbox!=='function')return reply(503,{error:'Execution disabled'});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return reply(415,{error:'Expected JSON'});
  if(active>=1)return reply(429,{error:'Model busy'});
  if(Number(req.headers['content-length'])>maxBytes)return reply(413,{error:'Request too large'});
  active++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  const closed=()=>{if(!res.writableEnded)controller.abort()};
  res.on('close',closed);
  try{
    let b;try{b=await readBody(req)}catch(e){return reply(e.status||400,{error:'Invalid request'})}
    if(execution){
      if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==1||typeof b.code!=='string'||!b.code.trim()||b.code.length>4800||Buffer.byteLength(b.code)>19200)return reply(400,{error:'Invalid Python draft'});
      return reply(200,await pythonSandbox(b.code,{signal:controller.signal}));
    }
    if(!requestValid(b,allowedModels))return reply(400,{error:'Invalid model or conversation'});
    const model=b.model;
    // The upstream destination and model are never selected from a requester URL.
    const structured=b.messages[0].content.includes('Return exactly one JSON object')||b.messages[0].content.includes('Return exactly one JSON');
    const stream=b.stream===true;
    if(stream&&structured)return reply(400,{error:'Streaming structured commands is not supported'});
    // Keep the configured model warm between short turns, but never select a
    // different model, host or inference option from arbitrary client fields.
    const budget=Math.max(32,Math.min(stream?256:structured&&b.messages[0].content.startsWith('You are VEYLQON AIR Agent,')?1600:1000,Math.trunc(Number(b.max_tokens)||300)));
    const result=await fetcher('http://127.0.0.1:11434/api/chat',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,messages:b.messages,stream,think:false,keep_alive:'5m',...(structured?{format:'json'}:{}),options:{temperature:structured?0:0.2,num_predict:structured?Math.max(64,budget):budget,num_ctx:stream?4096:8192}}),
      redirect:'error',signal:controller.signal
    });
    if(!result.ok)return reply(502,{error:'Local model unavailable'});
    if(stream){
      if(!result.body)return reply(502,{error:'Local model stream unavailable'});
      res.setHeader('Content-Type','text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control','no-store, no-transform');res.setHeader('X-Accel-Buffering','no');
      res.flushHeaders();
      const id='air-'+randomUUID();
      const write=async raw=>{
        if(res.destroyed||controller.signal.aborted)throw Error('Disconnected');
        if(!res.write('data: '+raw+'\n\n'))await once(res,'drain',{signal:controller.signal});
      };
      let total=0,finished=false;
      for await(const line of readAirLines(result.body,{signal:controller.signal})){
        if(!line)continue;
        const part=JSON.parse(line);
        if(part.error)throw Error('Model stream error');
        const content=part.message?.content;
        if(content!==undefined&&content!==null&&content!==''){
          if(typeof content!=='string'||content.length>2048||(total+=content.length)>1800)throw Error('Invalid stream text');
          await write(JSON.stringify({id,object:'chat.completion.chunk',model,choices:[{index:0,delta:{content},finish_reason:null}]}));
        }
        // Only expose ordinary response text. Never send the thinking field.
        if(part.done===true){finished=true;break;}
      }
      if(!finished||!total)throw Error('Incomplete model reply');
      await write('[DONE]');res.end();return;
    }
    const data=await result.json(),content=data.message?.content;
    if(typeof content!=='string'||!content.trim()||content.length>8000)return reply(502,{error:'Invalid local model reply'});
    return reply(200,{id:'air-'+randomUUID(),object:'chat.completion',model,choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}]});
  }catch{
    if(res.headersSent){if(!res.destroyed&&!res.writableEnded)res.end('data: {"error":"Model stream interrupted"}\n\n');return;}
    return reply(502,{error:'Local model unavailable or timed out'});
  }
  finally{clearTimeout(timer);res.off('close',closed);active--;}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let pythonSandbox=null;
 if(process.env.VEYLQON_AIR_EXECUTION_ENABLED==='true'){
  try{const {createPythonSandbox}=await import('./python-sandbox.mjs');pythonSandbox=await createPythonSandbox();console.log('AIR Python execution enabled after isolation probe.');}
  catch{console.error('AIR Python execution unavailable: isolation probe failed. Execution stays disabled.');}
 }
 const server=createAirModelGateway({secret:process.env.VEYLQON_AIR_API_KEY,model:process.env.VEYLQON_AIR_MODEL,agentModel:process.env.VEYLQON_AIR_AGENT_MODEL,pythonSandbox});
 const port=Number(process.env.PORT||8788);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Set a valid PORT');
 server.requestTimeout=12000;server.headersTimeout=10000;
 server.listen(port,'127.0.0.1',()=>console.log('VEYLQON AIR model gateway listening on loopback at '+port));
}
