import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_HEALTH_PRIVACY,validateHealthPrivacy} from '../../../server/products/health/privacy.js';
test('Health GPS and activities default private',()=>{assert.equal(DEFAULT_HEALTH_PRIVACY.gps_visibility,'Only Me');assert.equal(DEFAULT_HEALTH_PRIVACY.activity_visibility,'Only Me')});
test('rejects unsupported visibility and unknown privacy fields',()=>{assert.throws(()=>validateHealthPrivacy({gps_visibility:'Everyone'}));assert.throws(()=>validateHealthPrivacy({admin:true}))});
test('validates boolean preferences and partial changes',()=>{assert.deepEqual(validateHealthPrivacy({read_receipts:true}),{read_receipts:true});assert.throws(()=>validateHealthPrivacy({read_receipts:'true'}))});
