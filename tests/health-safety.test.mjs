import test from 'node:test';
import assert from 'node:assert/strict';
import {safetyDuration,safetyExpired} from '../server/products/health/safety.js';
test('safety durations must be explicit and bounded',()=>{assert.equal(safetyDuration(30),30);for(const x of [0,14,1441,2.5,'30',null])assert.throws(()=>safetyDuration(x));});
test('safety session expires even without scheduled worker',()=>{assert.equal(safetyExpired(null),true);assert.equal(safetyExpired({stopped_at:null,expires_at:'2020-01-01T00:00:00Z'}),true);assert.equal(safetyExpired({stopped_at:null,expires_at:'2099-01-01T00:00:00Z'}),false);assert.equal(safetyExpired({stopped_at:'2026-01-01',expires_at:'2099-01-01T00:00:00Z'}),true);});
