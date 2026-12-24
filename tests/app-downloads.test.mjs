import {test} from 'node:test';import assert from 'node:assert/strict';import {androidUrl,lifeDownloadActions,productDownloadActions} from '../web/core/app-downloads.js';import {appServices} from '../web/core/ecosystem-model.js';import {releaseRegistry,compareVersions} from '../server/core/app-releases.js';
class FakeNode{constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};}append(x){this.children.push(x)}setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.events[k]=v}}globalThis.Node=FakeNode;globalThis.document={createElement:t=>new FakeNode(t),createTextNode:t=>Object.assign(new FakeNode('text'),{text:t})};
const release=(id,name,version,extra={})=>({tag_name:id+'-android-v'+version,assets:[{name:name+'-'+version+'.apk',browser_download_url:'https://github.com/spacegost33/nova-x-ecosystem/releases/download/'+id+'-android-v'+version+'/'+name+'-'+version+'.apk',state:'uploaded',size:100}],...extra});
test('Life OS has native and PWA options; other apps only native',async()=>{let calls=0;const a=lifeDownloadActions(()=>{calls++});assert.equal(a.children.length,2);assert.equal(a.children[0].children[0].tag,'a');await a.children[1].events.click({currentTarget:a.children[1]});assert.equal(calls,1);for(const [id] of appServices){const b=productDownloadActions(id,()=>{throw Error('Unexpected PWA')});assert.equal(b.children.length,1);assert.equal(b.children[0].tag,['health','ai'].includes(id)?'a':'button')}assert.equal(androidUrl('__proto__'),null)});
test('separate versions; numeric order, not release order',()=>{const r=releaseRegistry([release('health','NOVA-Health','0.1.10'),release('life-os','NOVA-X-Life-OS','0.1.1'),release('health','NOVA-Health','0.1.9')]);assert.equal(r.health.version,'0.1.10');assert.equal(r.life.version,'0.1.1');assert.equal(compareVersions('0.1.10','0.1.9'),1)});
test('ignore draft, prerelease, missing or substituted assets',()=>{const bad=release('health','NOVA-Health','9.9.9');bad.assets[0].browser_download_url='https://evil.example/app.apk';assert.deepEqual(releaseRegistry([bad,release('health','NOVA-Health','1.0.0',{prerelease:true}),release('health','NOVA-Health','2.0.0',{draft:true}),release('health','NOVA-Health','3.0.0',{assets:[]})]),{})});
test('future services activate without source changes',()=>{assert.equal(releaseRegistry([release('learn','NOVA-Learn','0.1.0')]).learn.version,'0.1.0')});

test('repository rename and new AIR brand preserve strict release verification and legacy aliases',()=>{
 const legacy=release('health','NOVA-Health','1.33.0');legacy.assets[0].browser_download_url=legacy.assets[0].browser_download_url.replace('nova-x-ecosystem','VEYLQON');
 const modern=release('health','VEYLQON-Health','1.33.0');modern.assets[0].browser_download_url=modern.assets[0].browser_download_url.replace('nova-x-ecosystem','VEYLQON');
 legacy.assets.push(modern.assets[0]);
 const air=release('air','VEYLQON-AIR','1.33.0');air.assets[0].browser_download_url=air.assets[0].browser_download_url.replace('nova-x-ecosystem','VEYLQON');
 const r=releaseRegistry([legacy,air]);assert.match(r.health.url,/nova-x-ecosystem/);assert.match(r.health.brandedUrl,/VEYLQON-Health/);assert.match(r.ai.url,/VEYLQON-AIR/);
 const bad=release('air','VEYLQON-AIR','9.0.0');bad.assets[0].browser_download_url='https://github.com/other/VEYLQON/releases/download/air-android-v9.0.0/VEYLQON-AIR-9.0.0.apk';
 assert.deepEqual(releaseRegistry([bad]),{});
});

test('Shop tag and new brand preserve stable store ID and old aliases',()=>{
 const shop=release('shop','VEYLQON-Shop','1.33.4'),old=release('store','VEYLQON-Store','1.33.4');
 const r=releaseRegistry([old,shop]);assert.equal(r.store.version,'1.33.4');assert.match(r.store.brandedUrl,/shop-android-v1.33.4\/VEYLQON-Shop/);
 const invalid=release('shop','VEYLQON-Shop','1.33.5',{draft:true});assert.deepEqual(releaseRegistry([invalid]),{});
});
