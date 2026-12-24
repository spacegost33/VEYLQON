import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../apps/life-os-mobile/App.js',import.meta.url),'utf8');
const app=JSON.parse(readFileSync(new URL('../apps/life-os-mobile/app.json',import.meta.url)));
const pkg=JSON.parse(readFileSync(new URL('../apps/life-os-mobile/package.json',import.meta.url)));
test('VEYLQON Life OS v1.36.1 retains package identity and increments Android code',()=>{
 assert.equal(app.expo.version,'1.36.1');assert.equal(pkg.version,'1.36.1');
 assert.equal(app.expo.android.versionCode,10);assert.equal(app.expo.android.package,'com.novax.lifeos');
});
test('Chronos handles empty and invalid date filters without constructing an invalid month',()=>{
 assert.match(source,/parseDay\(selected\)\|\|new Date\(\)/);
 assert.doesNotMatch(source,/new Date\(selected\+'T12:00:00'\)/);
 assert.match(source,/onSelect\(active\?'':date\)/);
});
test('secondary buttons use theme-aware text and services have no GitHub fallback',()=>{
 assert.match(source,/secondary&&S\.secondaryText/);
 assert.match(source,/secondaryText:\{color:C\.text\}/);
 assert.match(source,/rel\.releases\[page\]\?rel\.install\(page\):rel\.refresh\(\)/);
 assert.doesNotMatch(source,/View Android releases/);
 assert.match(source,/Coming soon/);
});

test('native directory exposes released apps and active Shop/Learn only',async()=>{
 const {visibleServices,serviceLabel}=await import('../apps/life-os-mobile/src/service-directory.mjs');
 assert.deepEqual(visibleServices({},'checking'),['health','ai','learn','store']);
 assert.deepEqual(visibleServices({health:{},ai:{},finance:{},cloud:{},developer:{},pay:{},meet:{}},'ready'),['health','ai','learn','meet','store']);
 assert.deepEqual(visibleServices({},'ready'),['learn','store']);
 assert.equal(serviceLabel('ai'),'VEYLQON AIR');
 assert.equal(serviceLabel('store'),'VEYLQON Shop');
 assert.match(source,/const openAir=openAIR/);
});
