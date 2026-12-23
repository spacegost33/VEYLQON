// Persisted values express opt-in, not proof of microphone activity.
export const wakeModes=Object.freeze(['off','in_app','background']);
export function wakeAccountKey(origin,account){
    if(typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)||typeof account!=='string'||!account||account.length>200||account.includes('|'))return '';
    return origin+'|'+account;
}
export function wakeNonce(url){
    if(typeof url!=='string')return null;
    return /^novahealth:\/\/air\?wake=([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(url)?.[1]??null;
}
export function canArmWake({key,enabled,active,mode,mic,notifications,activated}){
    return !!key&&enabled===true&&active===true&&!activated&&['in_app','background'].includes(mode)&&mic===true&&notifications===true;
}
