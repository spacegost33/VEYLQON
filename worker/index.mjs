import {deploymentSetting,defaultPagesOrigin,trustedPagesRequestOrigin} from '../cloudflare/origins.js';
import {dispatch} from '../server/api.js';
import {pagesClientIP,configuredPagesOrigin} from '../server/core/pages-bridge.js';
import {finishHolidays} from '../server/core/holidays.js';
import {dispatchReminders} from '../server/core/notifications.js';
import {runScheduledWorkflows} from '../server/products/ai/air-workflows.js';
import {expireUnqualifiedClubs} from '../server/products/health/clubs.js';
import {reapUnfinishedVideos} from '../server/products/learn/skilqon-video.js';
import {mailReady,validMailbox} from '../server/core/gmail.js';
import {isIP} from 'node:net';
import {withDatabase,limiter} from './db.mjs';

const version='1.36.1';
const baseHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'DENY',
  'Strict-Transport-Security':'max-age=31536000','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"};
const json=(data,status=200)=>Response.json(data,{status,headers:baseHeaders});
function incoming(request,url,ip){
  return {method:request.method,url:url.pathname+url.search,headers:Object.fromEntries(request.headers),
    socket:{remoteAddress:ip},
    async *[Symbol.asyncIterator](){
      if(request.body)for await(const chunk of request.body)yield Buffer.from(chunk);
    }};
}

// Preserve session cookies, status and binary downloads from the shared Node handlers.
export async function handle(request,db,ip,rate=limiter(db),airPython=null,media=null){
  const url=new URL(request.url),path=decodeURIComponent(url.pathname),method=request.method;
  const req=incoming(request,url,ip);
  const headers=new Headers(baseHeaders);
  let status=200,response;
  const res={
    setHeader:(name,value)=>headers.set(name,value),
    writeHead(code,fields={}){status=code;for(const [k,v] of Object.entries(fields))headers.set(k,v);},
    end(data){response=new Response(method==='HEAD'||[204,304].includes(status)?null:data,{headers,status});}
  };
  const send=(data,code=200)=>{
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(data));return true;
  };
  const sendStream=body=>{
    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});
    res.end(body);return true;
  };
  const sendMedia=(body,status,fields)=>{const h=new Headers(baseHeaders);for(const [k,v] of Object.entries(fields))h.set(k,v);response=new Response(method==='HEAD'?null:body,{headers:h,status});return true};
  await dispatch({db,storage:null,req,res,send,sendStream,path,url,method,rate,clientIP:ip,airPython,media,sendMedia});
  return response||json({error:'Endpoint not found'},404);
}

export async function serve(request,env,open=withDatabase){
  try{
    const url=new URL(request.url);
    let path;
    try{path=decodeURIComponent(url.pathname);}catch{return json({error:'Invalid path'},400);}
    if(path==='/live')return json({status:'ok',version});
    if(!['/health','/ready'].includes(path)&&!path.startsWith('/api/'))return json({error:'Not found'},404);
    if(path.split('/').some(s=>s.startsWith('.'))||/\.(jks|keystore|pem|p12|sqlite|env|log|bak)$/i.test(path))return json({error:'Not found'},404);
    const ip=request.headers.get('cf-connecting-ip');
    const proxy=pagesClientIP(incoming(request,url,ip));
    if(!proxy&&(!ip||!isIP(ip)))return json({error:'Missing client address'},403);
    if(!proxy && (request.headers.has('cookie')||request.headers.has('origin')))return json({error:'Use VEYLQON Pages for web access'},403);
    if(process.env.NODE_ENV!=='production'||process.env.APP_ORIGIN!==configuredPagesOrigin(deploymentSetting(env,'PAGES_ORIGIN',defaultPagesOrigin)))
      return json({error:'Check production configuration'},503);
    // The runtime binding and process.env must select the same trusted site.
    if(configuredPagesOrigin(deploymentSetting(env,'PAGES_ORIGIN',defaultPagesOrigin))!==configuredPagesOrigin())
      return json({error:'Check production configuration'},503);
    if(proxy && request.headers.has('origin') && !trustedPagesRequestOrigin(request.headers.get('origin'),configuredPagesOrigin(),path))
      return json({error:'Cross-origin request rejected'},403);
    if(path==='/health'||path==='/ready'){
      return await open(env,async db=>{
        await db.query('SELECT 1');
        if(path==='/ready'){
          await db.query('SELECT id FROM public.nx2_users LIMIT 0');
          await db.query('SELECT token FROM public.nx2_sessions LIMIT 0');
          await db.query('SELECT k FROM nova_edge.limits LIMIT 0');

          const invalid = [];
          if (!validMailbox(process.env.GMAIL_SENDER))
            invalid.push('GMAIL_SENDER');

          for (const key of [
            'GMAIL_CLIENT_ID',
            'GMAIL_CLIENT_SECRET',
            'GMAIL_REFRESH_TOKEN'
          ]) {
            if (!/^[\x21-\x7e]+$/.test(process.env[key] || ''))
              invalid.push(key);
          }

          if (!/^[a-f0-9]{64}$/.test(deploymentSetting(process.env,'PROXY_SECRET') || ''))
            invalid.push('VEYLQON_PROXY_SECRET/NOVA_PROXY_SECRET');

          if (invalid.length)
            console.error('INVALID_CONFIG', invalid.join(', '));
          if(!mailReady()||!/^[a-f0-9]{64}$/.test(deploymentSetting(process.env,'PROXY_SECRET')||''))return json({status:'configuration_required'},503);
        }
        return json({status:'ok',version,database:'postgres',platform:'cloudflare'});
      });
    }
    if(deploymentSetting(env,'API_ENABLED')!=='true'||!mailReady()||!/^[a-f0-9]{64}$/.test(deploymentSetting(process.env,'PROXY_SECRET')||''))return json({error:'API not enabled'},503);
    return await open(env,db=>handle(request,db,proxy||ip,limiter(db),env.AIR_PYTHON,env.VEYLQON_SKILQON_VIDEO_ENABLED==='true'?env.SKILQON_MEDIA:null));
  }catch(e){
    if(e.status>=400&&e.status<=499)return json({error:e.message},e.status);
    console.error('VEYLQON API failure',/^[0-9A-Z_]{3,24}$/.test(e.code||'')?e.code:'internal');
    return json({error:'Service temporarily unavailable'},503);
  }
}
export default {
  fetch:(request,env)=>serve(request,env),
  async scheduled(event,env){
    if(deploymentSetting(env,'API_ENABLED')!=='true')return;
    await withDatabase(env,async db=>{
      await db.query('DELETE FROM nova_edge.limits WHERE until_at < now()');
      if(env.VEYLQON_SKILQON_VIDEO_ENABLED==='true'&&env.SKILQON_MEDIA)await reapUnfinishedVideos(db,env.SKILQON_MEDIA);
      if(env.VEYLQON_AIR_WORKFLOW_JOBS_ENABLED==='true')await runScheduledWorkflows(db,{env});
      if(deploymentSetting(env,'JOBS')!=='on')return;
      await finishHolidays(db);
      await expireUnqualifiedClubs(db);
      await dispatchReminders(db);
    });
  }
};
