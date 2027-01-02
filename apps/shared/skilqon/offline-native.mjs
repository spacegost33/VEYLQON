// Dependency injection keeps the shared module testable by both standalone apps.
import {ROUNDS,MAX_PLAINTEXT,toHex,fromHex,envelope,passphrase,safeSnapshot} from '../../../web/mentorslate/offline-format.mjs';
const encode=s=>{const normalized=Array.from(s,c=>c.length===1&&c.charCodeAt(0)>=0xD800&&c.charCodeAt(0)<=0xDFFF?'\uFFFD':c).join(''),escaped=encodeURIComponent(normalized),out=[];for(let i=0;i<escaped.length;i++){if(escaped[i]==='%'){out.push(parseInt(escaped.slice(i+1,i+3),16));i+=2}else out.push(escaped.charCodeAt(i))}return Uint8Array.from(out)};
const decode=bytes=>decodeURIComponent(Array.from(bytes,x=>'%'+x.toString(16).padStart(2,'0')).join(''));
export function nativeVaultCipher({pbkdf2Async,sha256,gcm}){
 const derive=(p,salt)=>pbkdf2Async(sha256,encode(passphrase(p)),salt,{c:ROUNDS,dkLen:32,asyncTick:12});
 async function decryptNativeVault(value,p,role){const v=envelope(value),k=await derive(p,fromHex(v.salt));try{let plain;try{plain=gcm(k,fromHex(v.iv)).decrypt(fromHex(v.data))}catch{throw Error('Incorrect passphrase or damaged archive.')}try{return safeSnapshot(JSON.parse(decode(plain)),role)}finally{plain.fill(0)}}finally{k.fill(0)}}
 async function encryptNativeVault(snapshot,p,random){const bytes=encode(JSON.stringify(safeSnapshot(snapshot)));if(bytes.length>MAX_PLAINTEXT)throw Error('Offline archive is too large.');const salt=await random(16),iv=await random(12),k=await derive(p,salt);try{return {v:1,rounds:ROUNDS,salt:toHex(salt),iv:toHex(iv),data:toHex(gcm(k,iv).encrypt(bytes))}}finally{k.fill(0);bytes.fill(0)}}
 return {decryptNativeVault,encryptNativeVault}
}
