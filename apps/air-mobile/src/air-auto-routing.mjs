// Local policy: no private model URL or credentials are ever selectable by the
// phone. Connectivity is a hint; the existing provider deadlines remain.
export function networkInfo(raw){
 if(!raw||typeof raw.internet!=='boolean'||typeof raw.wifi!=='boolean'||typeof raw.unmetered!=='boolean')return {known:false,internet:false,wifi:false,unmetered:false};
 return {known:true,internet:raw.internet,wifi:raw.wifi,unmetered:raw.unmetered};
}
export async function getNetwork(module){
 try{return networkInfo(await module?.networkStatus?.())}catch{return networkInfo(null)}
}
export const wifiDownloadAllowed=network=>network?.known===true&&network.internet===true&&network.wifi===true&&network.unmetered===true;
export function cloudAvailable({consent,token,network,backoff=0,now=Date.now()}){
 return consent===true&&typeof token==='string'&&token.length>0&&now>=backoff&&(network?.known!==true||network.internet===true);
}
export function canAutoPrepare({optedIn,active,idle,alreadyInstalled,network,lastAttempt=0,now=Date.now()}){
 return optedIn===true&&active===true&&idle===true&&alreadyInstalled!==true&&wifiDownloadAllowed(network)&&Number.isFinite(now)&&now-lastAttempt>=15*60*1000;
}
