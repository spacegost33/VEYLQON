import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('server import graph is included in the Docker build context and COPY instructions',()=>{
 // Catch a missing local runtime dependency before building the image. This
 // follows static relative imports and literal dynamic imports; the actual
 // docker compose startup in CI remains an independent end-to-end gate.
 const copies=read('Dockerfile').split(/\r?\n/).filter(l=>/^COPY\s/.test(l))
  .flatMap(l=>l.trim().split(/\s+/).slice(1,-1).filter(s=>!s.startsWith('--')));
 const include=read('.dockerignore').split(/\r?\n/).filter(l=>l.startsWith('!')).map(l=>l.slice(1));
 const covers=(rule,file)=>rule.endsWith('/**')?file.startsWith(rule.slice(0,-2)):rule.endsWith('/')?file===rule.slice(0,-1):rule===file;
 const copyCovers=file=>copies.some(src=>fs.statSync(path.join(root,src)).isDirectory()?file.startsWith(src.replace(/\/$/,'')+'/'):file===src);
 const seen=new Set();
 function visit(file){
  if(seen.has(file))return;
  seen.add(file);
  assert.ok(copyCovers(file),'Missing Docker COPY for '+file);
  assert.ok(include.some(rule=>covers(rule,file)),'Missing .dockerignore exception for '+file);
  if(!/\.(?:m?js|cjs)$/.test(file))return;
  const src=read(file);
  for(const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.[^'"\n]+)['"]/g)){
   const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1]));
   assert.ok(!target.startsWith('../'),'Import escaped source tree: '+target);
   assert.ok(fs.existsSync(path.join(root,target)),'Missing source dependency '+target+' from '+file);
   visit(target);
  }
 }
 visit('server/index.js');
 assert.ok(seen.has('apps/air-mobile/src/agent-tools.mjs'));
 assert.ok(seen.size>20);
});
