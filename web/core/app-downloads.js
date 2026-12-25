import {el,btn,muted,box} from './ui.js';
const names={life:'NOVA-X-Life-OS',health:'NOVA-Health',learn:'NOVA-Learn',finance:'NOVA-Finance',pay:'NOVA-Pay',cloud:'NOVA-Cloud',connect:'NOVA-Connect',meet:'NOVA-Meet',store:'NOVA-Store',developer:'NOVA-Developer',ai:'NOVA-AI'};
const branded={life:'VEYLQON-Life-OS',health:'VEYLQON-Health',learn:'VEYLQON-Learn',finance:'VEYLQON-Finance',pay:'VEYLQON-Pay',cloud:'VEYLQON-Cloud',connect:'VEYLQON-Connect',meet:'VEYLQON-Meet',store:'VEYLQON-Store',developer:'VEYLQON-Developer',ai:'VEYLQON-AIR'};
const repoPrefixes=['https://github.com/spacegost33/VEYLQON/releases/download/','https://github.com/spacegost33/nova-x-ecosystem/releases/download/'];
function releaseUrl(id,version,url){
 if(!Object.hasOwn(names,id)||!/^\d+\.\d+\.\d+$/.test(version||'')||typeof url!=='string')return false;
 const tags=id==='life'?['life-os']:id==='ai'?['ai','air']:id==='store'?['store','shop']:[id];
 return repoPrefixes.some(prefix=>url.slice(0,prefix.length).toLowerCase()===prefix.toLowerCase()&&tags.some(tag=>[names[id],branded[id],...(id==='store'?['VEYLQON-Shop']:[])].some(name=>url.slice(prefix.length)===tag+'-android-v'+version+'/'+name+'-'+version+'.apk')));
}

// Bootstrap only releases already published publicly and checked against the
// deployed release registry on 2026-12-23. A successful catalog response remains
// authoritative (including removals); the bootstrap is for unavailable API only.
const bootstrapReleases=Object.freeze(Object.fromEntries([
 ['life','life-os','VEYLQON-Life-OS'],
 ['health','health','VEYLQON-Health'],
 ['ai','air','VEYLQON-AIR']
].map(([id,tag,name])=>[id,Object.freeze({version:'1.33.3',url:repoPrefixes[0]+tag+'-android-v1.33.3/'+name+'-1.33.3.apk'})])));
export let androidReleases={...bootstrapReleases};
let inflight,last=-Infinity,verified={releases:{},checkedAt:null,stale:true};const liveNodes=new Map(),catalogListeners=new Set();
export function androidUrl(id){return Object.hasOwn(androidReleases,id)?androidReleases[id].url:null}
export function validateReleaseCatalog(data){const next={};for(const [id,r] of Object.entries(data?.releases||{})){if(r&&releaseUrl(id,r.version,r.url))next[id]={version:r.version,url:releaseUrl(id,r.version,r.brandedUrl)?r.brandedUrl:r.url};}return {releases:data?.checkedAt?next:{},checkedAt:data?.checkedAt||null,stale:!!data?.stale};}
export async function verifiedCatalog(){await refreshReleases();return verified;}
// The UI explicitly distinguishes the known-release fallback from a fresh
// verification; no unverified URL can become a live download action.
export function marketplaceCatalog(){return {releases:{...androidReleases},checkedAt:verified.checkedAt,stale:verified.stale||!verified.checkedAt};}
export function watchMarketplaceCatalog(listener){
 catalogListeners.add(listener);
 listener(marketplaceCatalog());
 void refreshReleases();
 return ()=>catalogListeners.delete(listener);
}
function notifyCatalog(){for(const listener of catalogListeners){try{listener(marketplaceCatalog());}catch(error){console.error('Marketplace render failed',error);}}}
function newer(a,b){
 if(!a)return b;if(!b)return a;
 const x=a.version.split('.').map(Number),y=b.version.split('.').map(Number);
 for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]?a:b;}
 return a;
}
export async function refreshReleases(){
 if(inflight)return inflight;if(Date.now()-last<300000)return androidReleases;last=Date.now();
 inflight=(async()=>{try{
  const res=await fetch('/api/app-releases',{cache:'no-store'});if(!res.ok)throw Error('Unavailable');const data=await res.json();
  if(!data?.checkedAt||!data.releases||typeof data.releases!=='object'||Array.isArray(data.releases)){verified={...verified,stale:true};return androidReleases;}
  verified=validateReleaseCatalog(data);
  if(verified.stale){for(const [id,release] of Object.entries(verified.releases))androidReleases[id]=newer(androidReleases[id],release);}
  else androidReleases=verified.releases;
  return androidReleases;
 }catch{verified={...verified,stale:true};return androidReleases;}finally{inflight=null;notifyCatalog();}})();
 return inflight;
}
function link(id){const href=androidUrl(id);return href?el('a',{class:'btn primary apk-download',href},'Download Android APK · '+androidReleases[id].version):el('button',{class:'btn',type:'button',disabled:true},'Download Android APK — coming soon')}
async function updateVisible(){await refreshReleases();for(const [node,id] of liveNodes){if(!node.isConnected){liveNodes.delete(node);continue}node.replaceChildren(link(id))}}
if(typeof window!=='undefined' && typeof window.setInterval==='function' && typeof document.addEventListener==='function'){window?.setInterval?.(()=>{if(!document.hidden)updateVisible()},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateVisible()})}
export function androidButton(id){const node=el('div',{},link(id));if(typeof window!=='undefined'){liveNodes.set(node,id);refreshReleases().then(()=>node.replaceChildren(link(id)))}return node;}
export function lifeDownloadActions(install){return el('div',{class:'row app-download-actions'},androidButton('life'),btn('Install PWA',install));}
export function productDownloadActions(id,install){return id==='life'?lifeDownloadActions(install):androidButton(id);}
export function lifeDownloadPanel(install){return box(lifeDownloadActions(install),muted('Android: native APK · iPhone or browser: install the Livtide PWA.'));}
