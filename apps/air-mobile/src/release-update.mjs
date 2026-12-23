// Standalone AIR checks the same public catalog as the VEYLQON marketplace.
// Only public branded AIR APK paths are accepted, never OwnerTest or arbitrary URLs.
const prefixes=['https://github.com/spacegost33/VEYLQON/releases/download/','https://github.com/spacegost33/nova-x-ecosystem/releases/download/'];
const versionParts=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v)&&v.split('.').every(x=>Number.isSafeInteger(Number(x)))?v.split('.').map(Number):null;
export function newerAirVersion(next,installed){
 const a=versionParts(next),b=versionParts(installed);
 if(!a||!b)return false;
 for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
 return false;
}
function trustedUrl(url,version){
 if(typeof url!=='string'||!versionParts(version))return false;
 return prefixes.some(prefix=>url.slice(0,prefix.length).toLowerCase()===prefix.toLowerCase()&&['air','ai'].some(tag=>url.slice(prefix.length)===tag+'-android-v'+version+'/VEYLQON-AIR-'+version+'.apk'));
}
const validSize=n=>Number.isSafeInteger(n)&&n>0&&n<=80*1024*1024;
export function selectAirUpdate(catalog,installed){
 if(!catalog||catalog.stale||typeof catalog.checkedAt!=='string'||!Number.isFinite(Date.parse(catalog.checkedAt)))return null;
 const r=catalog.releases?.ai;
 if(!r||!newerAirVersion(r.version,installed))return null;
 const branded=trustedUrl(r.brandedUrl,r.version)&&validSize(r.brandedSize);
 const url=branded?r.brandedUrl:r.url,size=branded?r.brandedSize:r.size;
 if(!trustedUrl(url,r.version)||!validSize(size))return null;
 return {version:r.version,url,size};
}
export async function checkAirUpdate({origin,installed,signal,fetcher=fetch}){
 if(!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)||!versionParts(installed))throw Error('Invalid release source');
 const response=await fetcher(origin+'/api/app-releases',{method:'GET',credentials:'omit',headers:{Accept:'application/json'},redirect:'error',signal});
 if(!response.ok)throw Error('Update catalog unavailable');
 const catalog=await response.json();
 if(catalog?.stale||typeof catalog?.checkedAt!=='string'||!Number.isFinite(Date.parse(catalog.checkedAt)))throw Error('Update catalog not verified');
 return selectAirUpdate(catalog,installed);
}
