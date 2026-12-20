import test from 'node:test';
import assert from 'node:assert/strict';
import {readJson} from '../server/core/util.js';
function parse(s){return readJson({headers:{'content-type':'application/json'},async *[Symbol.asyncIterator](){yield Buffer.from(s)}})}
test('bounded request structures',async()=>{
 for(const key of ['constructor','prototype','__proto__'])await assert.rejects(parse('{"nested":[{"'+key+'":1}]}'),{status:400});
 await assert.rejects(parse('{"x":'+'['.repeat(34)+'0'+']'.repeat(34)+'}'),{status:400});
 assert.deepEqual(await parse('{"x":[1,2]}'),{x:[1,2]});
});
