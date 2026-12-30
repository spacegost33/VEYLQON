import test from 'node:test';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import QRCode from 'qrcode';
import {profileQr,scanProfileJpeg,profileFromQr,decodeQrPhotoBase64} from '../src/fitvyn-qr.mjs';
const owner='ca3bd526-1d15-4ff3-b267-5b681a597e87';
function photo(q){
 const k=9,n=(q.size+8)*k,rgba=new Uint8Array(n*n*4).fill(255);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){let a=Math.floor(x/k)-4,b=Math.floor(y/k)-4;if(a>=0&&b>=0&&a<q.size&&b<q.size&&q.cells[b*q.size+a])rgba.fill(0,(y*n+x)*4,(y*n+x)*4+3)}
 return Uint8Array.from(jpeg.encode({data:rgba,width:n,height:n},85).data);
}
test('real profile QR survives JPEG capture and resolves only the canonical athlete ID',()=>{
 const q=profileQr(owner);assert.equal(q.cells.length,q.size*q.size);const bytes=photo(q);assert.equal(scanProfileJpeg(bytes),owner);assert.equal(scanProfileJpeg(decodeQrPhotoBase64(Buffer.from(bytes).toString('base64'))),owner);
});
test('external URLs, malformed and non-Fitvyn QR codes never launch actions',()=>{
 const other=QRCode.create('https://example.com/',{errorCorrectionLevel:'M'});assert.throws(()=>scanProfileJpeg(photo({size:other.modules.size,cells:Array.from(other.modules.data)})),/Not a Fitvyn/);
 assert.throws(()=>profileFromQr('fitvyn:athlete:v1:javascript:alert(1)'));assert.throws(()=>profileQr('not-id'));
});
