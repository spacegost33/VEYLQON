import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const versions=[
 ['life-os-mobile','VEYLQON Life OS','com.novax.lifeos',10,'life','1.36.1'],
 ['health-mobile','VEYLQON Health','com.novax.health',51,'health','1.36.1'],
 ['air-mobile','VEYLQON AIR','com.veylqon.air',13602,'air','1.36.2'],
 ['learn-mobile','VEYLQON Learn','com.veylqon.learn',13601,'learn','1.36.1'],
 ['shop-mobile','VEYLQON Shop','com.veylqon.shop',13307,'store','1.36.1']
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
