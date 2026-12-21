import {cp,mkdir,copyFile,rm,readdir} from 'node:fs/promises';
const out=new URL('../dist-web/',import.meta.url);
const web=new URL('../web/',import.meta.url);
for(const f of await readdir(web,{recursive:true,withFileTypes:true})){
 if(f.isSymbolicLink()||f.name.startsWith('.')||/\.(pem|key|sqlite|env|log|bak|dump|p12|jks|keystore)$/i.test(f.name))throw Error('Unexpected web artifact: '+f.name);
}
await rm(out,{force:true,recursive:true});
await cp(web,out,{recursive:true});
await mkdir(new URL('vendor/',out),{recursive:true});
await copyFile(new URL('../node_modules/jsqr/dist/jsQR.js',import.meta.url),new URL('vendor/jsqr.js',out));

for (const name of ['_headers','_routes.json']) await copyFile(new URL('../cloudflare/'+name,import.meta.url),new URL(name,out));
