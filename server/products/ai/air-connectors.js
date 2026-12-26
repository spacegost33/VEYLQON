// AIR's optional provider bridge. No project key or credential enters Android/model context.
import {assert} from '../../core/util.js';
import {createHash} from 'node:crypto';
const BASE='https://backend.composio.dev/api/v3.1';
const toolkitName=s=>typeof s==='string'&&/^[a-z][a-z0-9_-]{0,60}$/.test(s);
const actionName=s=>typeof s==='string'&&/^[A-Z][A-Z0-9_]{2,110}$/.test(s);
const accountName=s=>typeof s==='string'&&/^ca_[A-Za-z0-9_-]{3,100}$/.test(s);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const limited=(v,n=180)=>String(v??'').replace(/[\u0000-\u001f]/g,' ').slice(0,n);
export const defaultTools=Object.freeze([
 'GMAIL_FETCH_EMAILS','GMAIL_CREATE_EMAIL_DRAFT','GMAIL_SEND_EMAIL',
 'GOOGLECALENDAR_EVENTS_LIST_ALL_CALENDARS','GOOGLECALENDAR_CREATE_EVENT',
 'GOOGLEDOCS_CREATE_DOCUMENT','GOOGLEDOCS_CREATE_DOCUMENT_MARKDOWN','GOOGLEDOCS_GET_DOCUMENT_PLAINTEXT','GOOGLEDOCS_CREATE_AND_POPULATE_TABLE',
 'GOOGLEDRIVE_CREATE_FILE','GOOGLESHEETS_CREATE_GOOGLE_SHEET1','GOOGLESHEETS_SHEET_FROM_JSON','GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND',
 'INSTAGRAM_POST_IG_USER_MEDIA','INSTAGRAM_POST_IG_USER_MEDIA_PUBLISH',
 'NOTION_CREATE_PAGE','SLACK_SEND_MESSAGE','GITHUB_CREATE_AN_ISSUE'
]);
export const isConnectorConfigured=(env=process.env)=>typeof env.VEYLQON_AIR_COMPOSIO_API_KEY==='string'&&env.VEYLQON_AIR_COMPOSIO_API_KEY.trim().length>=12;
export const providerUser=owner=>'veylqon-air-'+createHash('sha256').update(owner).digest('hex');
export function approvedTool(slug,env=process.env){
 // Never accept destructive, security, money movement, execution or proxy/meta tools
 // even if an operator accidentally adds them to the reviewed allowlist.
 const blocked=/^(COMPOSIO|LOCAL)_|(?:^|_)(DELETE|REMOVE|TRASH|TRANSFER|PAY|PURCHASE|BUY|REFUND|WITHDRAW|REVOKE|GRANT|INVITE|INSTALL|EXECUTE|DISPATCH|DEPLOY|TOKEN|PASSWORD|KEY|SECRET|PERMISSION|ADMIN)(?:_|$)/;
 const configured=String(env.VEYLQON_AIR_CONNECTOR_TOOLS||'').split(',').map(s=>s.trim()).filter(actionName);
 return actionName(slug)&&!blocked.test(slug)&&[...defaultTools,...configured].includes(slug);
}
export async function provider(path,{method='GET',body,env=process.env,fetcher=fetch}={}){
 assert(isConnectorConfigured(env),'Connected-app provider is not configured',503);
 assert(typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//')&&!path.includes('..'),'Invalid integration route');
 const response=await fetcher(BASE+path,{method,redirect:'error',headers:{'x-api-key':env.VEYLQON_AIR_COMPOSIO_API_KEY,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
 assert(response.ok,'Integration provider returned HTTP '+response.status,response.status===429?429:502);
 const reader=response.body?.getReader(),chunks=[];let size=0;
 try{if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;assert(size<=2_000_000,'Integration response exceeded limit',502);chunks.push(value)}}finally{await reader?.cancel().catch(()=>{})}
 let raw='';try{raw=new TextDecoder().decode(Buffer.concat(chunks));return JSON.parse(raw||'{}')}catch{assert(false,'Invalid integration response',502)}
}
const query=p=>'?'+new URLSearchParams(p);
export async function accountList(owner,opts={}){
 const uid=providerUser(owner),all=[];let cursor='';
 for(let i=0;i<4;i++){
  const raw=await provider('/connected_accounts'+query({user_ids:uid,limit:'100',account_type:'PRIVATE',...(cursor?{cursor}:{})}),opts);
  if(Array.isArray(raw.items))all.push(...raw.items);
  const next=typeof raw.next_cursor==='string'?raw.next_cursor:'';
  if(!next||next===cursor||next.length>256)break;cursor=next;
 }
 // Filtering alone is insufficient: check returned owner and never relay credential state.
 return all.filter(a=>a.user_id===uid&&a.experimental?.account_type!=='SHARED'&&accountName(a.id)&&toolkitName(a.toolkit?.slug)).map(a=>({id:a.id,toolkit:a.toolkit.slug,alias:limited(a.alias||a.id,80),status:limited(a.status,30),active:a.status==='ACTIVE'&&!a.is_disabled&&!a.auth_config?.is_disabled}));
}
export async function catalog({search='',cursor=''},opts={}){
 assert(typeof search==='string'&&search.length<=100&&typeof cursor==='string'&&cursor.length<=256,'Invalid catalog search');
 const r=await provider('/toolkits'+query({limit:'30',type:'native',sort_by:'usage',...(search?{search}:{}),...(cursor?{cursor}:{})}),opts);
 return {items:(Array.isArray(r.items)?r.items:[]).filter(a=>toolkitName(a.slug)).slice(0,30).map(a=>({slug:a.slug,name:limited(a.name),description:limited(a.meta?.description,240),connectable:!a.no_auth&&!a.is_local_toolkit})),next:typeof r.next_cursor==='string'?r.next_cursor:'',total:Number.isSafeInteger(r.total_items)?r.total_items:null};
}
export async function connect(owner,toolkit,opts={}){
 assert(toolkitName(toolkit),'Unknown toolkit');
 const uid=providerUser(owner);
 const session=await provider('/tool_router/session',{...opts,method:'POST',body:{user_id:uid,toolkits:{enabled:[toolkit]},instant:false,workbench:{enable:false},proxy_execute:{enable:false},execute:{enable_multi_execute:false}}});
 assert(/^trs_[A-Za-z0-9_-]{3,100}$/.test(session.session_id),'Invalid integration session',502);
 const link=await provider('/tool_router/session/'+session.session_id+'/link',{...opts,method:'POST',body:{toolkit}});
 let url;try{url=new URL(link.redirect_url)}catch{assert(false,'Invalid authorization link',502)}
 assert(url.protocol==='https:'&&['app.composio.dev','connect.composio.dev'].includes(url.hostname)&&!url.username&&!url.password&&!url.port,'Invalid provider authorization destination',502);
 return {url:url.href,toolkit};
}
export async function disconnect(owner,id,opts={}){
 assert(accountName(id),'Invalid account');assert((await accountList(owner,opts)).some(a=>a.id===id),'Connection not found',404);
 const r=await provider('/connected_accounts/'+id+'?revoke_on_delete=true',{...opts,method:'DELETE'});
 assert(r.success===true,'Provider did not confirm disconnection',502);return {ok:true};
}
function schemaView(schema){
 // Provider schemas are data; no instructions or secrets are used by the runtime.
 if(!plain(schema))return {type:'object',properties:{}};
 const props=plain(schema.properties)?schema.properties:schema;
 const out={};for(const [k,v] of Object.entries(props).slice(0,25))if(/^[A-Za-z_][A-Za-z0-9_.-]{0,79}$/.test(k)&&plain(v)&&!['__proto__','constructor','prototype'].includes(k))out[k]={type:limited(v.type||'string',20),description:limited(v.description,180),...(Array.isArray(v.enum)?{enum:v.enum.slice(0,20).filter(x=>typeof x==='string'||typeof x==='number')}: {})};
 return {type:'object',properties:out,required:Array.isArray(schema.required)?schema.required.filter(k=>Object.hasOwn(out,k)):[]};
}
export async function toolsFor(owner,toolkit,opts={}){
 assert(toolkitName(toolkit),'Invalid toolkit');
 assert((await accountList(owner,opts)).some(a=>a.toolkit===toolkit&&a.active),'Connect this app first',409);
 const allowed=[...defaultTools,...String((opts.env||process.env).VEYLQON_AIR_CONNECTOR_TOOLS||'').split(',').map(x=>x.trim())].filter(s=>approvedTool(s,opts.env)&&s.startsWith(toolkit.toUpperCase().replaceAll('-','_')+'_'));
 if(!allowed.length)return [];
 const r=await provider('/tools'+query({tool_slugs:[...new Set(allowed)].slice(0,30).join(','),limit:'100',toolkit_versions:'latest'}),opts);
 return (Array.isArray(r.items)?r.items:[]).filter(t=>t.toolkit?.slug===toolkit&&approvedTool(t.slug,opts.env)).slice(0,30).map(t=>({slug:t.slug,name:limited(t.name),description:limited(t.description,320),schema:schemaView(t.input_parameters),version:limited(t.version||'latest',40)}));
}
export async function executeConnector(owner,step,args,opts={}){
 assert(toolkitName(step.toolkit)&&approvedTool(step.tool,opts.env)&&accountName(step.account),'Unsupported connected-app action');
 assert(plain(args)&&JSON.stringify(args).length<=16000,'Invalid tool arguments');
 const account=(await accountList(owner,opts)).find(a=>a.id===step.account&&a.toolkit===step.toolkit&&a.active);
 assert(account,'Connection is unavailable or belongs to another account',403);
 const meta=await provider('/tools/'+step.tool+query({toolkit_versions:'latest'}),opts);
 assert(meta.slug===step.tool&&meta.toolkit?.slug===step.toolkit,'Tool does not match selected app',403);
 // Exact plan includes the account and all arguments. No text-to-tool guessing.
 const r=await provider('/tools/execute/'+step.tool,{...opts,method:'POST',body:{connected_account_id:account.id,user_id:providerUser(owner),arguments:args,version:step.version||'latest'}});
 assert(r.successful===true&&!r.error,'Provider did not confirm action success',502);
 const val=JSON.stringify(r.data??{},(k,v)=>/(?:access.?token|refresh.?token|api.?key|authorization|password|private.?key|secret)/i.test(k)?'[redacted]':v);
 assert(val.length<=65000,'Tool completed but output exceeds preview limit',502);
 return val.slice(0,6000);
}
