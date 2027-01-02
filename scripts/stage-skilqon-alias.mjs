import {cp,copyFile,rm,access} from 'node:fs/promises';
const src=new URL('../dist-web/',import.meta.url),out=new URL('../dist-web-skilqon/',import.meta.url);
await access(new URL('mentorslate/index.html',src));
await rm(out,{recursive:true,force:true});await cp(src,out,{recursive:true});
await copyFile(new URL('mentorslate/index.html',src),new URL('index.html',out));
await copyFile(new URL('mentorslate/brand/favicon.ico',src),new URL('favicon.ico',out));
console.log('MentorSlate branch alias staged; primary dist-web unchanged.');
