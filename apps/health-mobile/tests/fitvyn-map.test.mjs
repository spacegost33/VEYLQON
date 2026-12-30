import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {geographicScreen,mapProvider,mapScreens} from '../src/fitvyn-map-policy.mjs';
import {htmlWithBootstrap,allowedNavigation} from '../src/stitch-host-model.mjs';
const source=readFileSync(new URL('../../../scripts/fitvyn-stitch/wiring/map.js',import.meta.url),'utf8');
const context={URL};vm.createContext(context);vm.runInContext(source,context);const M=context.FitvynMap;
const plain=v=>JSON.parse(JSON.stringify(v));
test('strict native permission and valid coordinates; never manufacture GPS from null, string or invalid input',()=>{
 for(const x of [{granted:true,status:'granted'},true,'granted'])assert.equal(M.granted(x),true);
 for(const x of [false,{granted:false,status:'denied'},'denied',undefined])assert.equal(M.granted(x),false);
 for(const x of [null,{lat:null,lon:null},{lat:'12.1',lon:'77.2'},{lat:90,lon:1},{lat:10,lon:181},{lat:NaN,lon:10}])assert.equal(M.point(x),null);
 assert.deepEqual(plain(M.point({latitude:12,longitude:77})),{lat:12,lon:77,segment:false});
 assert.equal(M.routeData([]).features.length,0);
});
test('real routes preserve breakpoints; viewport handles international longitude wrap',()=>{
 const p=[{lat:12,lon:77},{lat:12.001,lon:77.001},{lat:12.1,lon:77.1,segment:true},{lat:12.101,lon:77.101}];
 const r=plain(M.routeData(p));assert.deepEqual(r.features[0].geometry,{type:'MultiLineString',coordinates:[[[77,12],[77.001,12.001]],[[77.1,12.1],[77.101,12.101]]]});
 assert.equal(r.features[1].properties.kind,'start');assert.equal(r.features[2].properties.kind,'finish');
 assert.deepEqual(plain(M.viewport([{lat:10,lon:179},{lat:11,lon:-179}])).bounds,[[179,10],[181,11]]);
});
test('external map request is credential-free and restricted to the single official provider; ordinary screens stay isolated',()=>{
 assert.deepEqual(plain(M.allowedRequest(mapProvider+'/styles/liberty')),{url:mapProvider+'/styles/liberty',credentials:'omit'});
 for(const x of ['http://tiles.openfreemap.org/planet','https://tiles.openfreemap.org.evil.test/x','https://attacker@tiles.openfreemap.org/x','https://tiles.openfreemap.org/x?token=secret','https://example.org','file:///data','https://tiles.openfreemap.org:8888/x'])assert.throws(()=>M.allowedRequest(x));
 for(const n of mapScreens){assert(geographicScreen(n));const h=htmlWithBootstrap('<head></head>',{screen:n});assert(h.includes('connect-src '+mapProvider));assert(h.includes('worker-src blob:'));assert(h.includes("script-src 'unsafe-inline';"));assert(h.includes("frame-src 'none'"));}
 for(const n of [1,3,11,17,22,49,64,71,73,102,107,118,201])assert(htmlWithBootstrap('<head></head>',{screen:n}).includes("connect-src 'none'"));
 assert.equal(allowedNavigation(mapProvider),false);
});
test('generated map wiring exactly matches maintained source; only eligible map screens include the vendor',()=>{
 const bundle=readFileSync(new URL('../src/stitch-generated/map.js',import.meta.url),'utf8');const line=bundle.split('\n').find(x=>x.startsWith('export const mapWire='));assert.equal(JSON.parse(line.slice(21,-1)),source);
 const screens=readFileSync(new URL('../src/stitch-generated/screens.js',import.meta.url),'utf8');assert.match(screens,/geographicScreen\(id\)\?require\("\.\/map"\):null/);
});
