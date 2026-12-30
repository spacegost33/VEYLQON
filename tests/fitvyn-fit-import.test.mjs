import test from 'node:test';
import assert from 'node:assert/strict';
import {fitCrc,parseFitBase64} from '../server/products/health/fit-track.js';
import {start} from '../server/index.js';
function fit({bigEndian=false,compressed=false,backward=false}={}){
 const definition=Buffer.from([0x40,0,bigEndian?1:0,bigEndian?0:20,bigEndian?20:0,3,253,4,0x86,0,4,0x85,1,4,0x85]);
 const rec=(t,lat,lon,compress=false)=>{const r=Buffer.alloc(compress?9:13);r[0]=compress?0x80|(t&31):0;let offset=1;
 if(!compress){bigEndian?r.writeUInt32BE(t,offset):r.writeUInt32LE(t,offset);offset+=4}
 for(const v of [lat,lon]){bigEndian?r.writeInt32BE(Math.round(v*2147483648/180),offset):r.writeInt32LE(Math.round(v*2147483648/180),offset);offset+=4}
 return r};
 const t=1136073600, data=Buffer.concat([definition,rec(t,12.1,77.1),rec(backward?t-30:t+15,12.2,77.2,compressed)]);
 const head=Buffer.alloc(14);head[0]=14;head[1]=0x20;head.writeUInt32LE(data.length,4);head.write('.FIT',8);head.writeUInt16LE(fitCrc(head.subarray(0,12)),12);
 const content=Buffer.concat([head,data]);const crc=Buffer.alloc(2);crc.writeUInt16LE(fitCrc(content));return Buffer.concat([content,crc]);
}
test('FIT timed position records support little/big endian and compressed timestamps',()=>{
 for(const opt of [{},{bigEndian:true},{compressed:true}]){
  const a=parseFitBase64(fit(opt).toString('base64'));assert.equal(a.format,'FIT');assert.equal(a.points,2);assert.equal(a.elapsedSeconds,15);assert.ok(Math.abs(a.first.lat-12.1)<0.00001);
 }
});
test('FIT rejects corrupt checksum, truncated data, malformed encoding and backwards timestamps',()=>{
 const bad=fit();bad[24]^=1;
 assert.throws(()=>parseFitBase64(bad.toString('base64')),/checksum/);
 assert.throws(()=>parseFitBase64(fit().subarray(0,-1).toString('base64')),/truncated/);
 assert.throws(()=>parseFitBase64('not base64!'));
 assert.throws(()=>parseFitBase64(fit({backward:true}).toString('base64')),/chronological/);
});
test('FIT import preview, explicit confirmation, concurrent dedupe, ownership and export',async t=>{
 const app=await start(0);t.after(()=>app.close());const db=app.db,base='http://127.0.0.1:'+app.port;
 async function call(path,token,method='GET',body){const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}}
 async function reg(n){const x=await call('/api/mobile/register',null,'POST',{name:'fitimport'+n,email:'fitimport'+n+'@example.test',username:'fitimport'+n,phone:'+91999993400'+n,dob:'2000-01-01',gender:'Prefer not to say',password:'test-fit-import-pw123',confirmPassword:'test-fit-import-pw123',timezone:'UTC'});assert.equal(x.status,200);await db.query('UPDATE nx2_users SET email_verified=1 WHERE id=?',[x.data.user.id]);return x.data.token}
 const a=await reg(1),b=await reg(2),p='/api/health/imports',data={fitBase64:fit().toString('base64')};
 assert.equal((await call(p+'/preview',a,'POST',data)).data.preview.format,'FIT');
 assert.equal((await call(p,a,'POST',data)).status,400);
 const r=await Promise.all([call(p,a,'POST',{...data,confirm:true}),call(p,a,'POST',{...data,confirm:true})]);assert.deepEqual(r.map(x=>x.status).sort(),[200,201]);assert.equal(r[0].data.id,r[1].data.id);assert.equal(r[0].data.verified,false);
 assert.equal((await call(p,b)).data.items.length,0);
 assert.equal((await call('/api/health/fitvyn/export?section=imports',a)).data.items[0].format,'FIT');
 assert.equal((await call('/api/health/fitvyn/export?section=imports',b)).data.items.length,0);
 assert.equal((await call('/api/health/fitvyn/activities',a)).data.items.length,0);
 assert.equal((await call(p+'/'+r[0].data.id,b,'DELETE')).status,404);
});
