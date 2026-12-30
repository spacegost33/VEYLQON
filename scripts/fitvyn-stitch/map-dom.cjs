/* Deterministic integration test of the real map controller with a mock map engine.
   It tests consent and DOM states, not the remote vector tile renderer. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require(process.env.JSDOM_MODULE||'jsdom');
const dom=new JSDOM('<html><body><section style="position:relative;height:300px"><svg id="map"><text>Local route outline</text></svg></section></body></html>',{runScripts:'outside-only',url:'https://fitvyn.local/'}),w=dom.window;
const stores={},requests=[],opened=[],pick=[],notes=[];let count=0,instance;
w.FV={state:(k,...a)=>a.length?stores[k]=a[0]:stores[k],native:async(a,b)=>opened.push([a,b]),toast:s=>notes.push(s)};
class MockMap{
 constructor(o){this.options=o;this.events={};this.source=null;this.layers=[];this.center={lat:o.center[1],lng:o.center[0]};this.z=o.zoom;instance=this;count++;requests.push(o.transformRequest(o.style));}
 on(n,f){this.events[n]=f;} emit(n,x){this.events[n]?.(x)} remove(){this.removed=true} getSource(){return this.source} addSource(id,obj){this.source={data:obj.data,setData:v=>this.source.data=v}} addLayer(obj){this.layers.push(obj)} fitBounds(b){this.bounds=b} jumpTo(c){this.center={lng:c.center[0],lat:c.center[1]};this.z=c.zoom} easeTo(o){if(o.zoom!=null)this.z=o.zoom;if(o.center)this.center={lng:o.center[0],lat:o.center[1]};this.movement=o} getCenter(){return this.center} getZoom(){return this.z} resize(){} areTilesLoaded(){return true}
}
w.maplibregl={Map:MockMap};w.eval(fs.readFileSync(path.join(__dirname,'wiring/map.js'),'utf8'));
const svg=w.document.querySelector('#map'),coords=[{lat:12.9,lon:77.5},{lat:12.91,lon:77.51}];
const c=w.FitvynMap.mount(svg,{points:coords,onPick:p=>pick.push(p)});assert.equal(count,0);assert.match(w.document.body.textContent,/Enable street maps/);assert.equal(svg.style.visibility,'visible');
c.zoomBy(1);assert.match(notes.at(-1),/Enable or retry/);w.document.querySelector('.fv-map-status>button').click();assert.equal(count,1);assert.equal(requests[0].credentials,'omit');assert.equal(stores.fitvynStreetMapEnabled,true);
instance.emit('style.load');instance.emit('idle');assert.match(w.document.querySelector('.fv-map-status').textContent,/Street map/);assert.equal(svg.style.visibility,'hidden');assert.equal(instance.source.data.features[0].geometry.coordinates.length,1);assert(instance.layers.some(x=>x.id==='fv-route'));c.zoomBy(1);assert.equal(instance.movement.zoom,5);c.north();assert.equal(instance.movement.bearing,0);instance.emit('click',{lngLat:{lat:12.8,lng:77.3}});assert.equal(pick[0].lat,12.8);c.update({points:[...coords,{lat:12.92,lon:77.52}],follow:true});assert.equal(instance.source.data.features[0].geometry.coordinates[0].length,3);
instance.emit('webglcontextlost');assert.equal(svg.style.visibility,'visible');assert.match(w.document.querySelector('.fv-map-status').textContent,/unavailable/);w.document.querySelector('.fv-map-status>button').click();assert.equal(count,2);instance.emit('style.load');instance.emit('idle');w.confirm=()=>true;w.document.querySelector('.fv-map-status>button').click();assert.equal(svg.style.visibility,'visible');assert.equal(stores.fitvynStreetMapEnabled,false);assert.equal(instance.removed,true);
c.destroy();dom.window.close();console.log('Map controller DOM integration passed: consent gating, actual route geometry, camera controls, click pick, live updates, offline fallback, revocation and cleanup.');
