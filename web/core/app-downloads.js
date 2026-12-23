import {el,btn,muted,box} from './ui.js';
const base='https://github.com/spacegost33/nova-x-ecosystem/releases/download/';
const names={life:'NOVA-X-Life-OS',health:'NOVA-Health',learn:'NOVA-Learn',finance:'NOVA-Finance',pay:'NOVA-Pay',cloud:'NOVA-Cloud',connect:'NOVA-Connect',meet:'NOVA-Meet',store:'NOVA-Store',developer:'NOVA-Developer',ai:'NOVA-AI'};
const branded={life:'VEYLQON-Life-OS',health:'VEYLQON-Health',learn:'VEYLQON-Learn',finance:'VEYLQON-Finance',pay:'VEYLQON-Pay',cloud:'VEYLQON-Cloud',connect:'VEYLQON-Connect',meet:'VEYLQON-Meet',store:'VEYLQON-Store',developer:'VEYLQON-Developer',ai:'VEYLQON-AIR'};
const repoPrefixes=['https://github.com/spacegost33/VEYLQON/releases/download/','https://github.com/spacegost33/nova-x-ecosystem/releases/download/'];
function releaseUrl(id,version,url){
 if(!Object.hasOwn(names,id)||!/^\d+\.\d+\.\d+$/.test(version||'')||typeof url!=='string')return false;
 const tags=id==='life'?['life-os']:id==='ai'?['ai','air']:[id];
 return repoPrefixes.some(prefix=>url.slice(0,prefix.length).toLowerCase()===prefix.toLowerCase()&&tags.some(tag=>[names[id],branded[id]].some(name=>url.slice(prefix.length)===tag+'-android-v'+version+'/'+name+'-'+version+'.apk')));
}

export let androidReleases={life:{version:'0.1.0',url:base+'life-os-android-v0.1.0/NOVA-X-Life-OS-0.1.0.apk'},health:{version:'0.1.0',url:base+'health-android-v0.1.0/NOVA-Health-0.1.0.apk'}};
let inflight,last=0,verified={releases:{},checkedAt:null,stale:true};const liveNodes=new Map();
export function androidUrl(id){return Object.hasOwn(androidReleases,id)?androidReleases[id].url:null}
export function validateReleaseCatalog(data){const next={};for(const [id,r] of Object.entries(data?.releases||{})){if(r&&releaseUrl(id,r.version,r.url))next[id]={version:r.version,url:releaseUrl(id,r.version,r.brandedUrl)?r.brandedUrl:r.url};}return {releases:data?.checkedAt?next:{},checkedAt:data?.checkedAt||null,stale:!!data?.stale};}
export async function verifiedCatalog(){await refreshReleases();return verified;}
export async function refreshReleases(){if(inflight)return inflight;if(Date.now()-last<300000)return androidReleases;last=Date.now();inflight=(async()=>{try{const res=await fetch('/api/app-releases',{cache:'no-store'});if(!res.ok)throw Error('Unavailable');const data=await res.json();if(data.stale&&!data.checkedAt){verified={...verified,stale:true};return androidReleases;}verified=validateReleaseCatalog(data);if(!verified.checkedAt)return androidReleases;androidReleases=verified.releases;return androidReleases}catch{verified={...verified,stale:true};return androidReleases}finally{inflight=null}})();return inflight}
function link(id){const href=androidUrl(id);return href?el('a',{class:'btn primary apk-download',href},'Download Android APK · '+androidReleases[id].version):el('button',{class:'btn',type:'button',disabled:true},'Download Android APK — coming soon')}
async function updateVisible(){await refreshReleases();for(const [node,id] of liveNodes){if(!node.isConnected){liveNodes.delete(node);continue}node.replaceChildren(link(id))}}
if(typeof window!=='undefined' && typeof window.setInterval==='function' && typeof document.addEventListener==='function'){window?.setInterval?.(()=>{if(!document.hidden)updateVisible()},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateVisible()})}
export function androidButton(id){const node=el('div',{},link(id));if(typeof window!=='undefined'){liveNodes.set(node,id);refreshReleases().then(()=>node.replaceChildren(link(id)))}return node;}
export function lifeDownloadActions(install){return el('div',{class:'row app-download-actions'},androidButton('life'),btn('Install PWA',install));}
export function productDownloadActions(id,install){return id==='life'?lifeDownloadActions(install):androidButton(id);}
export function lifeDownloadPanel(install){return box(lifeDownloadActions(install),muted('Android: native APK · iPhone or browser: install the Life OS PWA.'));}
