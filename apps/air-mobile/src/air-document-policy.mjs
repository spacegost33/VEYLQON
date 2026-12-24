export const DOCUMENT_MAX_BYTES=32768;
const allowed=new Set('txt md markdown csv json js mjs ts jsx tsx py kt kts java c h cpp rs go sql html css xml yaml yml sh'.split(' '));
const ext=name=>name.split('.').at(-1).toLowerCase();
export function validExportFilename(name){
 return typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}\.[A-Za-z0-9]{1,10}$/.test(name)&&allowed.has(ext(name));
}
export function documentBytes(text){
 if(typeof text!=='string'||text.length>DOCUMENT_MAX_BYTES)return null;
 let bytes=0;
 for(const char of text){
  const cp=char.codePointAt(0);
  if(cp<32&&cp!==9&&cp!==10&&cp!==13||cp>=127&&cp<=159||cp>=0xd800&&cp<=0xdfff||cp>=0x202a&&cp<=0x202e||cp>=0x2066&&cp<=0x2069)return null;
  bytes+=cp<0x80?1:cp<0x800?2:cp<0x10000?3:4;
  if(bytes>DOCUMENT_MAX_BYTES)return null;
 }
 return bytes;
}
export function reviewedDocument(name,content){
 const bytes=documentBytes(content);
 return validExportFilename(name)&&bytes!==null?Object.freeze({filename:name,content,bytes}):null;
}
