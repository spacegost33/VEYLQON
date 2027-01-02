import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const versions=[
 ['life-os-mobile','Livtide','com.novax.lifeos',12,'life','1.36.3'],
 ['health-mobile','Fitvyn','com.novax.health',59,'health','1.43.0'],
 ['air-mobile','AIR','com.veylqon.air',13703,'air','1.37.3'],
 ['learn-mobile','MentorSlate','com.veylqon.learn',13700,'learn','1.37.0'],
 ['shop-mobile','Bookvyn','com.veylqon.shop',13309,'store','1.36.3']
];
test('five separate app identities preserve package updates and use distinct launcher icons',()=>{
 const hashes=new Set();
 for(const [dir,name,pkg,code,web,version] of versions){
  const x=JSON.parse(read('apps/'+dir+'/app.json')).expo;
  assert.equal(x.name,name);assert.equal(x.version,version);assert.equal(x.android.package,pkg);assert.equal(x.android.versionCode,code);
  const icon=read('apps/'+dir+'/assets/icon.png');assert.equal(icon.subarray(1,4).toString(),'PNG');
  assert.ok(read('apps/'+dir+'/assets/adaptive.png').length>1000);
  assert.ok(read('web/assets/products/'+web+'-app.png').length>1000);
  hashes.add(createHash('sha256').update(icon).digest('hex'));
 }
 assert.equal(hashes.size,5);
 const company=createHash('sha256').update(read('web/assets/nova-icon-512.png')).digest('hex');
 assert.ok(!hashes.has(company));
});

test('independent visible brands retain unified VEYLQON endorsement and marketplace keys',async()=>{
 const {marketplaceListings}=await import('../web/core/marketplace.js');
 const releases=Object.fromEntries(['life','health','ai','learn','store'].map(id=>[id,{}]));
 assert.deepEqual(marketplaceListings({releases}).map(({id,name})=>[id,name]),[
  ['life','Livtide'],['health','Fitvyn'],['ai','AIR'],['learn','MentorSlate'],['store','Bookvyn']
 ]);
 for(const [dir,name] of versions){
  const path=dir==='health-mobile'?'apps/health-mobile/src/auth-experience.js':`apps/${dir}/App.js`;
  const body=read(path).toString();assert.ok(body.includes(name));assert.ok(body.includes('by VEYLQON'));
 }
 const {parsePhoneCommand,PHONE_APPS}=await import('../apps/air-mobile/src/phone-controls.mjs');
 for(const [brand,wire] of [['Livtide','veylqon life os'],['Fitvyn','veylqon health'],['Bookvyn','veylqon shop'],['MentorSlate','veylqon learn']]){
  assert.deepEqual(parsePhoneCommand('open '+brand),{type:'launch',app:wire});assert.equal(PHONE_APPS[wire],brand);
 }
});
