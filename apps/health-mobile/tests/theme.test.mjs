import test from 'node:test';import assert from 'node:assert/strict';import {palette,resolveMode} from '../src/theme.mjs';
test('dark uses cyan actions and green success',()=>{const p=palette('dark');assert.equal(p.bg,'#000000');assert.equal(p.cyan,'#00F5FF');assert.equal(p.green,'#ADFF00');assert.notEqual(p.cyan,p.green)});
test('light has independent accessible colors',()=>{const p=palette('light');assert.equal(p.bg,'#F5F9FF');assert.equal(p.cyan,'#008FAF');assert.equal(p.green,'#008F59')});
test('system follows Android while explicit choices override',()=>{assert.equal(resolveMode('System','light'),'light');assert.equal(resolveMode('System','dark'),'dark');assert.equal(resolveMode('Dark','light'),'dark');assert.equal(resolveMode('Light','dark'),'light')});
