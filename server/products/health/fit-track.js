import {assert} from '../../core/util.js';

const MAX_BYTES=1500000, FIT_EPOCH=Date.UTC(1989,11,31);
export function fitCrc(bytes){
 let crc=0;
 for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc&1)?(crc>>>1)^0xa001:crc>>>1;}
 return crc;
}
// FIT records can change local definitions and byte order between messages.
// Decode only the documented standard record position/time fields; skip the
// remaining (including developer fields). No uploaded telemetry is trusted.
export function parseFitBase64(input){
 assert(typeof input==='string'&&input.length<=2000000&&/^[A-Za-z0-9+/]+={0,2}$/.test(input),'Invalid FIT file encoding');
 const b=Buffer.from(input,'base64');
 assert(b.toString('base64')===input&&b.length>=14&&b.length<=MAX_BYTES,'Invalid FIT file size or encoding');
 const header=b[0];assert((header===12||header===14)&&b.toString('ascii',8,12)==='.FIT','Invalid FIT header');
 const end=header+b.readUInt32LE(4);
 assert(end+2===b.length&&end>header,'Invalid or truncated FIT data');
 if(header===14){const h=b.readUInt16LE(12);assert(h===0||fitCrc(b.subarray(0,12))===h,'FIT header checksum failed')}
 assert(fitCrc(b.subarray(0,end))===b.readUInt16LE(end),'FIT file checksum failed');
 let offset=header,lastTimestamp=null;
 const defs=new Map(), points=[];
 const need=n=>assert(offset+n<=end,'Truncated FIT record');
 while(offset<end){
  const type=b[offset++],compressed=!!(type&128),local=compressed?(type>>5)&3:type&15;
  if(!compressed&&(type&64)){
   need(5);offset++;const architecture=b[offset++];assert(architecture===0||architecture===1,'Invalid FIT byte order');
   const little=architecture===0,global=little?b.readUInt16LE(offset):b.readUInt16BE(offset);offset+=2;
   const count=b[offset++],fields=[];need(count*3);
   for(let i=0;i<count;i++){const num=b[offset++],size=b[offset++],base=b[offset++];assert(size>0,'Invalid FIT field size');fields.push({num,size,base})}
   let devSize=0;if(type&32){need(1);const n=b[offset++];need(n*3);for(let i=0;i<n;i++){offset++;const size=b[offset++];offset++;assert(size>0,'Invalid FIT developer field');devSize+=size}}
   defs.set(local,{global,little,fields,devSize});continue;
  }
  const d=defs.get(local);assert(d,'FIT data has no definition');
  let timestamp=null,lat=null,lon=null;
  if(compressed){assert(lastTimestamp!==null&&d.fields[0]?.num===253&&d.fields[0]?.size===4,'Unsupported compressed FIT timestamp');timestamp=(lastTimestamp-(lastTimestamp%32))+(type&31);if(timestamp<lastTimestamp)timestamp+=32}
  for(let i=0;i<d.fields.length;i++){
   const f=d.fields[i];if(compressed&&i===0)continue;need(f.size);
   if(f.size===4){
    if(f.num===253&&(f.base&31)===6){const t=d.little?b.readUInt32LE(offset):b.readUInt32BE(offset);if(t!==0xffffffff)timestamp=t}
    if(d.global===20&&(f.num===0||f.num===1)&&(f.base&31)===5){const v=d.little?b.readInt32LE(offset):b.readInt32BE(offset);if(v!==0x7fffffff){if(f.num===0)lat=v*180/2147483648;else lon=v*180/2147483648}}
   }
   offset+=f.size;
  }
  need(d.devSize);offset+=d.devSize;
  if(timestamp!==null)lastTimestamp=timestamp;
  if(d.global!==20||timestamp===null||timestamp<0x10000000||lat===null||lon===null||Math.abs(lat)>90||Math.abs(lon)>180)continue;
  const time=new Date(FIT_EPOCH+timestamp*1000).toISOString();
  assert(points.length===0||time>=points.at(-1).time,'Track timestamps must be chronological');
  points.push({lat,lon,time});assert(points.length<=10000,'Maximum 10,000 GPS points per import');
 }
 assert(points.length>=2,'FIT track needs at least two valid timed GPS points');
 return {format:'FIT',points:points.length,start:points[0].time,end:points.at(-1).time,elapsedSeconds:Math.round((Date.parse(points.at(-1).time)-Date.parse(points[0].time))/1000),first:points[0],last:points.at(-1)};
}
