import test from 'node:test';
import assert from 'node:assert/strict';
import {lazySettingsDatabase,loadStartupApp} from '../src/startup-model.mjs';
test('settings DB is not initialized during module load and transient failure does not poison retry',()=>{
 let attempts=0,initialized=0;
 const db={execSync(sql){assert.equal(sql,'CREATE TABLE');initialized++}};
 const open=lazySettingsDatabase({openDatabaseSync(){if(++attempts===1)throw Error('Storage unavailable');return db}},'appearance.db','CREATE TABLE');
 assert.equal(attempts,0);assert.throws(()=>open(),/Storage unavailable/);assert.equal(open(),db);assert.equal(open(),db);assert.equal(attempts,2);assert.equal(initialized,1);
});
test('a failed schema initialization closes the failed handle but never deletes data',()=>{
 let closed=0,attempt=0;
 const db={execSync(){if(!attempt++)throw Error('locked')},closeSync(){closed++}};
 const open=lazySettingsDatabase({openDatabaseSync:()=>db},'goals.db','CREATE');
 assert.throws(()=>open(),/locked/);assert.equal(closed,1);assert.equal(open(),db);
});
test('module evaluation error becomes recoverable startup state',()=>{
 const e=Error('native module missing');assert.deepEqual(loadStartupApp(()=>{throw e}),{component:null,error:e});
 assert.equal(loadStartupApp(()=>({default:()=>null})).error,null);
 assert.ok(loadStartupApp(()=>({})).error);assert.ok(loadStartupApp(()=>({default:null})).error);
});

import {startupDiagnostic} from '../src/startup-model.mjs';
test('support code classifies native render failures without exposing exception text',()=>{
 assert.equal(startupDiagnostic('RENDER',Error('Text strings must be rendered within a <Text> component.')),'RENDER-TEXT');
 assert.equal(startupDiagnostic('RENDER',Error('Invalid weekly range')),'RENDER-DATE');
 assert.equal(startupDiagnostic('SCREEN',new TypeError('private user value')),'SCREEN-TYPE');
 assert.equal(startupDiagnostic('MODULE',Error('native module is missing')),'MODULE-NATIVE');
 assert.equal(startupDiagnostic('RENDER',Error('private@example.test, token abc')),'RENDER-OTHER');
});
