import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hubNavigation,hubSection,catalogApps,filterCatalog} from '../web/core/mineral-hub.js';
import {appServices,webRoute} from '../web/core/ecosystem-model.js';
import {validateReleaseCatalog} from '../web/core/app-downloads.js';
test('hub has exactly five primary destinations; all service and compatibility routes remain distinct',()=>{
 assert.deepEqual(hubNavigation.map(x=>x[1]),['Life OS','Analytics','Services','AIR','Profile']);
 assert.deepEqual(catalogApps.map(x=>x.id),appServices.map(x=>x[0]));
 for(const a of catalogApps){
  assert.equal(hubSection('catalog',a.id),'Services');
  assert.equal(hubSection(...webRoute(a.id,'legacy')),'Services');
 }
 assert.equal(hubSection(...webRoute('health','gps')),'Services');
 assert.equal(hubSection('air','hub'),'AIR');
 assert.equal(hubSection('life','analytics'),'Analytics');
 assert.equal(hubSection('account','privacy'),'Profile');
 assert.equal(hubSection('life','planner'),'Life OS');
 assert.deepEqual(webRoute('life','focus'),['learn','hub']);
});
test('catalog search, categories and shortcuts only show listed releases or explicitly active development',()=>{
 assert.equal(filterCatalog('running').length,0);
 assert.deepEqual(filterCatalog('fitness').map(x=>x.id),['health']);
 assert.deepEqual(filterCatalog('','Finance').map(x=>x.id),[]);
 assert.deepEqual(filterCatalog('','My shortcuts',['money','connect']).map(x=>x.id),[]);
 assert.deepEqual(filterCatalog('','All',[]).map(x=>x.id),['life','health','ai','learn','store']);
 assert.equal(filterCatalog('','My shortcuts',[]).length,0);
 const state={releases:{life:{version:'1.33.3'},health:{version:'1.33.3'},ai:{version:'1.33.3'}}};
 const apps=filterCatalog('','All',[],state,['learn','store','ai']);
 assert.deepEqual(apps.map(a=>[a.id,a.availability]),[['life','released'],['health','released'],['ai','released'],['learn','development'],['store','development']]);
 assert.equal(apps.find(a=>a.id==='store').name,'VEYLQON Shop');
 assert.deepEqual(filterCatalog('','Shopping',undefined,state,['store']).map(x=>x.id),['store']);
 assert.deepEqual(filterCatalog('','My shortcuts',['store','finance'],state,['store']).map(x=>x.id),['store']);
 assert.equal(filterCatalog('','All',[],{releases:{}},[]).length,0);
 assert.deepEqual(filterCatalog('','All',[],{releases:{...state.releases,finance:{version:'1.33.3'}}},['finance','pay','cloud','developer']).map(x=>x.id),['life','health','ai']);
});
test('catalog never treats fallback data or substituted URLs as verified releases',()=>{
 const good={version:'0.1.0',url:'https://github.com/spacegost33/nova-x-ecosystem/releases/download/health-android-v0.1.0/NOVA-Health-0.1.0.apk'};
 assert.deepEqual(validateReleaseCatalog({releases:{health:good}}).releases,{});
 const current=validateReleaseCatalog({checkedAt:'2026-12-22T00:00:00Z',stale:false,releases:{health:good,learn:{...good,url:'https://evil.example/learn.apk'},unknown:good}});
 assert.deepEqual(current.releases,{health:good});
 assert.equal(current.stale,false);
 assert.equal(validateReleaseCatalog({checkedAt:'2026-12-22T00:00:00Z',stale:true,releases:{health:good}}).stale,true);
});
