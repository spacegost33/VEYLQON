import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';

const root=new URL('../',import.meta.url);
const gen=new URL('apps/health-mobile/src/stitch-generated/',root);
const read=p=>readFileSync(p,'utf8');
const unpack=p=>JSON.parse(read(p).split('\n').find(l=>l.startsWith('export default ')).slice(15,-1));
test('136 authentic screen identities and bundled images; admin files isolated from consumer APK manifest',()=>{
 const manifest=JSON.parse(read(new URL('docs/FITVYN-STITCH-SOURCE-MANIFEST.json',root)));
 assert.deepEqual(manifest.filter(x=>x.role==='consumer').map(x=>x.screen),Array.from({length:118},(_,i)=>i+1));
 assert.deepEqual(manifest.filter(x=>x.role==='admin').map(x=>x.screen),Array.from({length:18},(_,i)=>i+201));
 const map=read(new URL('screens.js',gen)),assets=unpack(new URL('assets.js',gen));
 assert.equal(Object.keys(assets).length,5);
 for(const [hash,uri] of Object.entries(assets)){assert.match(uri,/^data:image\/(png|webp|jpeg|gif);base64,/);assert.equal(createHash('sha256').update(uri).digest('hex'),hash)}
 assert.equal(readdirSync(gen).filter(p=>/^screen-\d{3}\.js$/.test(p)).length,118);
 assert.doesNotMatch(map,/require\("\.\/screen-20[1-9]/);
 for(const r of manifest.filter(x=>x.role==='consumer')){
  const p=String(r.screen).padStart(3,'0'),html=unpack(new URL('screen-'+p+'.js',gen));
  assert.match(html,new RegExp('name="fitvyn-screen" content="'+r.screen+'"'));
  assert.doesNotMatch(html,/<script\b|<iframe\b|<object\b|<embed\b|\sonclick=|<link[^>]*https?:/i);
  assert.match(html,/FV-RUNTIME/);
  for(const m of html.matchAll(/__FV_ASSET_([a-f0-9]{64})__/g))assert.ok(assets[m[1]]);
 }
 const adminPath=new URL('web/fitvyn-admin/',root);
 for(const n of manifest.filter(x=>x.role==='admin')){
  const html=read(new URL(n.screen+'/index.html',adminPath));
  assert.match(html,/\/fitvyn-admin\/runtime\.js/);assert.match(html,/\/fitvyn-admin\/admin\.js/);
  assert.doesNotMatch(html,/<script[^>]*src="https?:|\sonclick=/i);
 }
});

test('embedded consumer behavior matches maintained Stitch wiring',()=>{const common=read(new URL('common.js',gen)).split('\n');for(const k of ['core','advanced']){const line=common.find(l=>l.startsWith('export const '+k+'='));assert.equal(JSON.parse(line.slice(line.indexOf('=')+1,-1)),read(new URL('scripts/fitvyn-stitch/wiring/'+k+'.js',root)))}});

test('consumer runtime bundles motion with the maintained bridge, admin uses bridge only',()=>{
 const common=read(new URL('common.js',gen)).split('\n');
 const runtime=common.find(l=>l.startsWith('export const runtime='));
 const base=read(new URL('scripts/fitvyn-stitch/runtime.js',root));
 assert.equal(JSON.parse(runtime.slice(runtime.indexOf('=')+1,-1)),read(new URL('scripts/fitvyn-stitch/motion.js',root))+'\n'+base);
 assert.equal(read(new URL('web/fitvyn-admin/runtime.js',root)),base);
});
