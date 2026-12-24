// One public release registry; no credentials or account information leave VEYLQON.
const repos=['https://github.com/spacegost33/VEYLQON/releases/download/','https://github.com/spacegost33/nova-x-ecosystem/releases/download/'];
const names={life:'NOVA-X-Life-OS',health:'NOVA-Health',learn:'NOVA-Learn',finance:'NOVA-Finance',pay:'NOVA-Pay',cloud:'NOVA-Cloud',connect:'NOVA-Connect',meet:'NOVA-Meet',store:'NOVA-Store',developer:'NOVA-Developer',ai:'NOVA-AI'};
const branded={life:'VEYLQON-Life-OS',health:'VEYLQON-Health',learn:'VEYLQON-Learn',finance:'VEYLQON-Finance',pay:'VEYLQON-Pay',cloud:'VEYLQON-Cloud',connect:'VEYLQON-Connect',meet:'VEYLQON-Meet',store:'VEYLQON-Store',developer:'VEYLQON-Developer',ai:'VEYLQON-AIR'};
const safeAsset=(item,asset)=>item.assets?.find(a=>a.name===asset&&repos.some(prefix=>typeof a.browser_download_url==='string'&&a.browser_download_url.slice(0,prefix.length).toLowerCase()===prefix.toLowerCase()&&a.browser_download_url.slice(prefix.length)===item.tag_name+'/'+asset)&&a.state==='uploaded'&&Number.isSafeInteger(a.size)&&a.size>0);
export function compareVersions(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i]?1:-1}return 0}
export function releaseRegistry(items){
 const releases={};
 for(const item of items){
  if(item.draft||item.prerelease)continue;
  const m=/^([a-z-]+)-android-v(\d+\.\d+\.\d+)$/.exec(item.tag_name||'');if(!m)continue;
  const id=m[1]==='life-os'?'life':m[1]==='air'?'ai':m[1]==='shop'?'store':m[1],version=m[2];
  if(!Object.hasOwn(names,id)||version.split('.').some(n=>!Number.isSafeInteger(Number(n))))continue;
  const legacyName=names[id]+'-'+version+'.apk',newName=branded[id]+'-'+version+'.apk';
  const old=safeAsset(item,legacyName),modern=(id==='store'&&safeAsset(item,'VEYLQON-Shop-'+version+'.apk'))||safeAsset(item,newName),match=old||modern;
  if(!match)continue;
  if(!releases[id]||compareVersions(version,releases[id].version)>0||(id==='store'&&version===releases[id].version&&modern?.name.startsWith('VEYLQON-Shop-')&&!releases[id].brandedUrl?.includes('/VEYLQON-Shop-'))){
   // Old clients accept only the historic path/name. When the legacy alias exists,
   // preserve that URL (GitHub redirects it after rename); modern clients prefer
   // the independently validated new branded asset if published.
   const url=old?repos[1]+item.tag_name+'/'+legacyName:modern.browser_download_url;
   releases[id]={version,url,size:match.size,notes:String(item.body||'').slice(0,1000),...(modern?{brandedUrl:modern.browser_download_url,brandedSize:modern.size}:{})};
  }
 }
 return releases;
}
let cache=null,lastAttempt=0,inflight=null;
export async function getAppReleases(){if(inflight)return inflight;if(Date.now()-lastAttempt<300000)return cache||{releases:{},checkedAt:null,stale:true};lastAttempt=Date.now();inflight=(async()=>{try{const all=[];for(let page=1;page<=10;page++){const fetchPage=repo=>fetch('https://api.github.com/repos/spacegost33/'+repo+'/releases?per_page=100&page='+page,{headers:{Accept:'application/vnd.github+json','User-Agent':'VEYLQON-release-registry'},signal:AbortSignal.timeout(8000)});let res=await fetchPage('VEYLQON');if(res.status===404)res=await fetchPage('nova-x-ecosystem');if(!res.ok)throw Error('GitHub unavailable');const data=await res.json();if(!Array.isArray(data))throw Error('Invalid response');all.push(...data);if(data.length<100)break;if(page===10)throw Error('Release listing limit');}cache={releases:releaseRegistry(all),checkedAt:new Date().toISOString(),stale:false};return cache}catch{return cache={...(cache||{releases:{},checkedAt:null}),stale:true}}finally{inflight=null}})();return inflight}
