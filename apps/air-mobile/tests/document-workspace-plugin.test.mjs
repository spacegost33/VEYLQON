import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Module from 'node:module';
const require=createRequire(import.meta.url);
test('standalone document workspace plugin installs native package idempotently and adds no permissions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'air-document-plugin-'));
 const main={contents:'val packageList = PackageList(this).packages.apply {'};
 const fixture={withMainApplication:(config,callback)=>{callback({modResults:main,modRequest:{platformProjectRoot:dir}});return config}};
 const loader=Module._load;
 try{
   Module._load=function(request,...args){if(request==='expo/config-plugins')return fixture;return loader.call(this,request,...args)};
   const plugin=require('../with-document-workspace.js');
   assert.throws(()=>plugin({android:{package:'com.novax.health'}}),/standalone/);
   for(let i=0;i<2;i++)plugin({android:{package:'com.veylqon.air'}});
   assert.equal((main.contents.match(/add\(AirDocumentWorkspacePackage\(\)\)/g)||[]).length,1);
   const base=join(dir,'app/src/main/java/com/veylqon/air');
   const native=await readFile(join(base,'AirDocumentWorkspace.kt'),'utf8');
   assert.match(native,/Intent\.ACTION_OPEN_DOCUMENT/);
   assert.match(native,/Intent\.ACTION_CREATE_DOCUMENT/);
   assert.match(native,/AirAccountGate\.allows/);
   assert.match(native,/DocumentsContract\.isDocumentUri/);
   assert.match(native,/AirDocumentPolicy\.readBounded/);
   assert.doesNotMatch(native,/ACTION_OPEN_DOCUMENT_TREE|takePersistableUriPermission|requirePermission|File\(|HttpURLConnection|OkHttp|https?:\/\//);
   const policy=await readFile(join(base,'AirDocumentPolicy.kt'),'utf8');assert.match(policy,/MAX_BYTES=32768/);
 }finally{Module._load=loader;await rm(dir,{recursive:true,force:true})}
});
