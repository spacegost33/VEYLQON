// Repack maintained behavior only; no changes to original screen HTML,
// embedded art, font or shared CSS. Useful when the original export is not here.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const here=__dirname,root=path.resolve(here,'../..'),dir=path.join(root,'apps/health-mobile/src/stitch-generated');
const read=f=>fs.readFileSync(f,'utf8');
const base=read(path.join(here,'runtime.js'));
const inputs={runtime:read(path.join(here,'motion.js'))+'\n'+base,core:read(path.join(here,'wiring/core.js')),advanced:read(path.join(here,'wiring/advanced.js'))};
const pack=t=>JSON.stringify(t).replace(/<\//g,'<\\/').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const common=path.join(dir,'common.js'),lines=read(common).split('\n');
for(const [key,value] of Object.entries(inputs)){const prefix='export const '+key+'=',matches=lines.map((l,i)=>l.startsWith(prefix)?i:-1).filter(i=>i>=0);if(matches.length!==1)throw Error('Missing or duplicate '+key);lines[matches[0]]=prefix+pack(value)+';'}
fs.writeFileSync(common,lines.join('\n'));
fs.writeFileSync(path.join(root,'web/fitvyn-admin/runtime.js'),base);
console.log('Repacked maintained consumer runtime and admin bridge; original screen and CSS unchanged.');
