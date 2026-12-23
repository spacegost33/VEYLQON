// A private local Ollama gateway. Expose only this authenticated endpoint via HTTPS.
import {createServer} from 'node:http';
import {timingSafeEqual,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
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
function requestValid(b,model){
 return b&&b.model===model&&(!('stream' in b)||b.stream===false)&&
 Array.isArray(b.messages)&&b.messages.length>=2&&b.messages.length<=21&&b.messages[0]?.role==='system'&&b.messages.at(-1)?.role==='user'&&
 b.messages.every((m,i)=>m&&typeof m.content==='string'&&m.content.trim()&&m.content.length<=64000&&(i===0||['user','assistant'].includes(m.role)))&&
 b.messages.reduce((n,m)=>n+m.content.length,0)<=68000;
}
export function createAirModelGateway({secret,model,fetcher=fetch}){
 if(!secretOK(secret)||!modelOK(model))throw Error('Set a strong VEYLQON_AIR_API_KEY and a local VEYLQON_AIR_MODEL.');
 let active=0;
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.setHeader('X-Content-Type-Options','nosniff');
  const reply=(status,body)=>{if(!res.destroyed){res.statusCode=status;res.end(JSON.stringify(body));}};
  if(req.method!=='POST'||req.url!=='/v1/chat/completions')return reply(404,{error:'Not found'});
  if(!authorized(req.headers.authorization,secret))return reply(401,{error:'Unauthorized'});
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return reply(415,{error:'Expected JSON'});
  if(active>=1)return reply(429,{error:'Model busy'});
  if(Number(req.headers['content-length'])>maxBytes)return reply(413,{error:'Request too large'});
  active++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  const closed=()=>{if(!res.writableEnded)controller.abort()};
  res.on('close',closed);
  try{
    let b;try{b=await readBody(req)}catch(e){return reply(e.status||400,{error:'Invalid request'})}
    if(!requestValid(b,model))return reply(400,{error:'Invalid model or conversation'});
    // The upstream destination and model are never selected from a requester URL.
    const structured=b.messages[0].content.includes('Return exactly one JSON object')||b.messages[0].content.includes('Return exactly one JSON');
    const result=await fetcher('http://127.0.0.1:11434/api/chat',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,messages:b.messages,stream:false,think:false,...(structured?{format:'json'}:{}),options:{temperature:structured?0:0.2,num_predict:Math.max(64,Math.min(1000,Number(b.max_tokens)||300)),num_ctx:8192}}),
      redirect:'error',signal:controller.signal
    });
    if(!result.ok)return reply(502,{error:'Local model unavailable'});
    const data=await result.json(),content=data.message?.content;
    if(typeof content!=='string'||!content.trim()||content.length>8000)return reply(502,{error:'Invalid local model reply'});
    return reply(200,{id:'air-'+randomUUID(),object:'chat.completion',model,choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}]});
  }catch{return reply(502,{error:'Local model unavailable or timed out'})}
  finally{clearTimeout(timer);res.off('close',closed);active--;}
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const server=createAirModelGateway({secret:process.env.VEYLQON_AIR_API_KEY,model:process.env.VEYLQON_AIR_MODEL});
 const port=Number(process.env.PORT||8788);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Set a valid PORT');
 server.requestTimeout=12000;server.headersTimeout=10000;
 server.listen(port,'127.0.0.1',()=>console.log('VEYLQON AIR model gateway listening on loopback at '+port));
}
