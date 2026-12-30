/* Real Chromium smoke test against the provider. No user coordinates or account data. */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../..'),file=path.join(root,'apps/health-mobile/src/stitch-generated/map.js');
const content=Object.fromEntries(fs.readFileSync(file,'utf8').split('\n').filter(l=>l.startsWith('export const ')).map(l=>{const i=l.indexOf('=');return [l.slice(13,i),JSON.parse(l.slice(i+1,-1))]}));
const esc=x=>x.replace(/<\/script/gi,'<\\/script');
(async()=>{
 const {htmlWithBootstrap}=await import(path.join(root,'apps/health-mobile/src/stitch-host-model.mjs'));
 const html=htmlWithBootstrap('<html><head><style>'+content.mapCss+'</style></head><body style="margin:0"><section style="position:relative;width:390px;height:500px;"><svg id="preview" style="width:100%;height:100%;background:#dfeae1"><text x="10" y="20">Local route outline</text></svg></section><script>window.FV={state:(k,...a)=>a.length?window[k]=a[0]:window[k],native:async()=>({})};</script><script>'+esc(content.mapVendor)+'</script><script>'+esc(content.mapWire)+'</script><script>window.controller=FitvynMap.mount(document.querySelector("svg"),{points:[{lat:12.9745,lon:77.5944},{lat:12.9750,lon:77.5962}]});</script></body></html>',{screen:57});
 const server=http.createServer((q,r)=>{r.setHeader('Content-Type','text/html');r.end(html)});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;try{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});

  const page=await browser.newPage({viewport:{width:390,height:520}});const requests=[],errors=[];page.on('request',r=>{if(r.url().includes('tiles.openfreemap.org'))requests.push(r.url())});page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>{if(r.url().includes('tiles.openfreemap.org'))errors.push(r.failure()?.errorText+' '+r.url())});
  await page.goto('http://127.0.0.1:'+server.address().port);await page.getByRole('button',{name:'Enable street maps'}).waitFor();assert.equal(requests.length,0,'private GPS viewport must not request provider before consent');
  await page.getByRole('button',{name:'Enable street maps'}).click();await page.waitForFunction(()=>{const n=document.querySelector('.fv-map-status');return n?.innerText.includes('Street map')||n?.innerText.includes('unavailable')},{timeout:30000});
  const result=await page.locator('.fv-map-status').innerText();console.log('Online browser state:',result,'provider requests:',requests.length);if(errors.length)console.log('Browser errors:',errors.slice(0,10));
  assert(requests.length>0,'real provider requests made');assert(requests.every(u=>new URL(u).origin==='https://tiles.openfreemap.org'));assert(!result.includes('unavailable'), 'online street tile map rendered');assert.equal(await page.locator('.fv-geographic-map').evaluate(e=>getComputedStyle(e).visibility),'visible');
  if(process.env.MAP_SCREENSHOT)await page.screenshot({path:process.env.MAP_SCREENSHOT});
  const offline=await browser.newPage({viewport:{width:390,height:520}});await offline.route('https://tiles.openfreemap.org/**',r=>r.abort());await offline.goto('http://127.0.0.1:'+server.address().port);await offline.getByRole('button',{name:'Enable street maps'}).click();await offline.getByText('Street map unavailable. Saved GPS route remains visible.').waitFor({timeout:25000});assert.equal(await offline.locator('#preview').evaluate(e=>getComputedStyle(e).visibility),'visible');
  console.log('Offline fallback retained route; consent and provider origin passed.');
 }finally{try{await browser?.close()}finally{server.close()}}
})().catch(e=>{console.error(e);process.exitCode=1});
