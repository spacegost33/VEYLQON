import QRCode from 'qrcode';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
const prefix='fitvyn:athlete:v1:';
const id=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function profileQr(owner){
 if(!id.test(owner))throw Error('Invalid Fitvyn athlete.');
 const q=QRCode.create(prefix+owner.toLowerCase(),{errorCorrectionLevel:'M'});
 return {size:q.modules.size,cells:Array.from(q.modules.data,Number)};
}
export function profileFromQr(value){
 if(typeof value!=='string'||!value.startsWith(prefix)||!id.test(value.slice(prefix.length)))throw Error('Not a Fitvyn athlete QR code.');
 return value.slice(prefix.length).toLowerCase();
}
export function scanProfileJpeg(bytes){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>2000000)throw Error('Choose a smaller QR photo.');
 const image=jpeg.decode(bytes,{useTArray:true,formatAsRGBA:true,maxResolutionInMP:4,maxMemoryUsageInMB:32});
 if(!image.width||!image.height||image.width*image.height>4000000)throw Error('QR photo too large.');
 const found=jsQR(new Uint8ClampedArray(image.data.buffer,image.data.byteOffset,image.data.byteLength),image.width,image.height,{inversionAttempts:'attemptBoth'});
 if(!found)throw Error('No QR code found. Retake the photo in good light.');
 return profileFromQr(found.data);
}

// Avoid relying on a browser-only atob global in the Android runtime.
export function decodeQrPhotoBase64(value){
 if(typeof value!=='string'||value.length>2666668||value.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Invalid QR photo data.');
 const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',size=value.length/4*3-(value.endsWith('==')?2:value.endsWith('=')?1:0);
 const bytes=new Uint8Array(size);let at=0;for(let i=0;i<value.length;i+=4){const n=(chars.indexOf(value[i])<<18)|(chars.indexOf(value[i+1])<<12)|(Math.max(chars.indexOf(value[i+2]),0)<<6)|Math.max(chars.indexOf(value[i+3]),0);if(at<size)bytes[at++]=n>>16&255;if(at<size)bytes[at++]=n>>8&255;if(at<size)bytes[at++]=n&255;}return bytes;
}
