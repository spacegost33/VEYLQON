export const SKILQON_ORIGIN='https://mentorslate.veylqon.pages.dev';
export const portalEntry=role=>SKILQON_ORIGIN+'/mentorslate/s/'+({L:'L001',T:'T001',A:'A001'}[role]||'L001')+'.html';
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const roles={L:'(?:00[1-9]|0[1-9][0-9]|10[0-9]|11[0-2])',T:'(?:00[1-9]|0[1-7][0-9]|08[0-4])',A:'(?:00[1-9]|0[1-3][0-9]|04[0-8])'};
export const canonicalPortalPattern=role=>'https://mentorslate\\.veylqon\\.pages\\.dev/mentorslate/s/'+role+roles[role]+'\\.html(?:\\?id='+uuid+'(?:&lesson='+uuid+')?|\\?q=(?:[A-Za-z0-9_.~+\\-]|%[0-9A-Fa-f]{2}){0,100})?';
export function portalAllowed(raw,role){return typeof raw==='string'&&raw.length<=300&&Object.hasOwn(roles,role)&&!/[\s\\#]/.test(raw)&&new RegExp('^'+canonicalPortalPattern(role)+'$').test(raw)}

export function permissionSettingsAllowed(role,raw,current,message){if(raw!==current||!portalAllowed(raw,role)||!['L','T'].includes(role)||typeof message!=='string'||message.length>100)return false;try{const data=JSON.parse(message);const u=new URL(raw);return data&&Object.keys(data).length===1&&data.type==='skilqon-permission-settings'&&u.pathname==='/mentorslate/s/'+(role==='L'?'L112':'T082')+'.html'}catch{return false}}

export function offlineMessage(role,raw,current,message){if(raw!==current||!portalAllowed(raw,role)||!['L','T'].includes(role)||typeof message!=='string'||message.length>263000)return null;const u=new URL(raw);if(!(role==='L'?['/mentorslate/s/L040.html','/mentorslate/s/L106.html']:['/mentorslate/s/T080.html']).includes(u.pathname))return null;try{const v=JSON.parse(message);if(!v||!['skilqon-offline-load','skilqon-offline-save','skilqon-offline-clear','skilqon-offline-open'].includes(v.type)||typeof v.requestId!=='string'||!/^[0-9a-f]{16}$/.test(v.requestId))return null;if(v.type==='skilqon-offline-save'){if(Object.keys(v).length!==3||!v.envelope||typeof v.envelope!=='object')return null}else if(Object.keys(v).length!==2)return null;return v}catch{return null}}

export function officialPolicyUrl(role,raw,current,message){
 if(raw!==current||!portalAllowed(raw,role)||!['L','T'].includes(role)||typeof message!=='string'||message.length>100)return null
 const route=role==='L'?'L110':'T078';if(new URL(raw).pathname!=='/mentorslate/s/'+route+'.html')return null
 try{const m=JSON.parse(message);if(m&&Object.keys(m).length===2&&m.type==='skilqon-policy'&&['privacy','terms'].includes(m.policy))return 'https://veylqon.pages.dev/'+m.policy+'.html'}catch{}return null
}
export const MAX_NATIVE_EXPORT=2*1024*1024;
export function nativeFileMessage(role,raw,current,message){
 if(raw!==current||!portalAllowed(raw,role)||!['L','T'].includes(role)||typeof message!=='string'||message.length>Math.ceil(MAX_NATIVE_EXPORT/3)*4+500)return null
 const screen=new URL(raw).pathname.split('/').at(-1).replace('.html',''),allowed=role==='L'?['L032','L038','L039','L054','L078','L104','L109']:['T033','T058','T061'];if(!allowed.includes(screen))return null
 try{const m=JSON.parse(message);if(!m||Object.keys(m).length!==5||m.type!=='skilqon-save-file'||typeof m.name!=='string'||m.name.length>150||typeof m.data!=='string'||m.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(m.data)||!Number.isSafeInteger(m.size)||m.size<1||m.size>MAX_NATIVE_EXPORT||m.data.length!==Math.ceil(m.size/3)*4||m.data.length*3/4-(m.data.endsWith('==')?2:m.data.endsWith('=')?1:0)!==m.size)return null
 const types={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','text/plain':m.name.toLowerCase().endsWith('.pgn')?'pgn':'txt','application/json':'json'};if(!Object.hasOwn(types,m.mime))return null;const ext=types[m.mime];if(!ext||m.mime==='application/json'&&screen!=='L104'||screen==='L104'&&m.mime!=='application/json')return null
 if(m.mime==='application/pdf'&&!m.data.startsWith('JVBERi0')||m.mime==='image/png'&&!m.data.startsWith('iVBORw0KGgo')||m.mime==='image/jpeg'&&!m.data.startsWith('/9j/'))return null
 const base=m.name.replace(/\.[^.]*$/,'').replace(/[^A-Za-z0-9_-]+/g,'_').slice(0,80).replace(/^_+|_+$/g,'')||'MentorSlate_file';return {name:base+'.'+ext,mime:m.mime,data:m.data,size:m.size}
 }catch{return null}
}
