import test from 'node:test';
import assert from 'node:assert/strict';
import {researchRequest,validateResearchResponse,lookupPublicReference} from '../src/air-research.mjs';
import {readFileSync} from 'node:fs';
const origin='https://test.example', token='test-token';
const response={source:'Wikipedia',limited:true,results:[{title:'Water cycle',summary:'The water cycle describes the movement of water.',url:'https://en.wikipedia.org/wiki/Water_cycle'}]};
test('only explicit public lookups are captured; private queries and secrets refused',()=>{
 assert.deepEqual(researchRequest('Hey AIR, could you research Water cycle?'),{query:'Water cycle?'});
 assert.deepEqual(researchRequest('look up photosynthesis please'),{query:'photosynthesis'});
 assert.deepEqual(researchRequest('research'),{query:null});
 for(const input of ['look up my inbox','research my account','research https://evil.test','look up test@example.com','look up 9876543210','research password abc'])assert.deepEqual(researchRequest(input),{query:null},input);
 for(const input of ['do not research volcanoes','what is a volcano','please open my account','read my screen'])assert.equal(researchRequest(input),null,input);
});
test('only expected Wikipedia article URLs are rendered; no arbitrary URLs or instructions executed',()=>{
 assert.deepEqual(validateResearchResponse(response),response);
 assert.deepEqual(validateResearchResponse({source:'Wikipedia',limited:true,results:[]}).results,[]);
 for(const url of ['https://evil.test/wiki/Water_cycle','http://en.wikipedia.org/wiki/Water_cycle','https://en.wikipedia.org@evil.test/wiki/Water_cycle','https://en.wikipedia.org/wiki/Other_article','https://en.wikipedia.org/wiki/Water_cycle?x=7','javascript:alert(1)','https://en.wikipedia.org/wiki/Water_cycle#fragment'])assert.throws(()=>validateResearchResponse({...response,results:[{...response.results[0],url}]}),/URL/);
 assert.throws(()=>validateResearchResponse({...response,results:Array(4).fill(response.results[0])}),/invalid/i);
 assert.throws(()=>validateResearchResponse({...response,results:[{...response.results[0],summary:'x'.repeat(701)}]}),/invalid/i);
});
test('separate exact consent required and only current query sent with authentication',async()=>{
 const calls=[],fetcher=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify(response),{headers:{'Content-Type':'application/json'}})};
 await assert.rejects(lookupPublicReference({origin,token,query:'Water cycle',fetcher}),/review/i);
 await assert.rejects(lookupPublicReference({origin,token,query:'my password',confirmed:true,fetcher}),/review/i);
 assert.equal(calls.length,0);
 assert.deepEqual(await lookupPublicReference({origin,token,query:'Water cycle',confirmed:true,language:'en',fetcher}),response);
 assert.equal(calls[0].url,origin+'/api/ai/air-research');
 assert.deepEqual(JSON.parse(calls[0].options.body),{query:'Water cycle',language:'en',consent:true});
 assert.equal(calls[0].options.headers.Authorization,'Bearer '+token);
 assert.equal(calls[0].options.redirect,'error');
 assert.equal(calls[0].options.credentials,'omit');
 const ctl=new AbortController();ctl.abort();
 await assert.rejects(lookupPublicReference({origin,token,query:'Water cycle',confirmed:true,signal:ctl.signal,fetcher}),/cancelled/i);
 assert.equal(calls.length,1);
 await assert.rejects(lookupPublicReference({origin,token,query:'Water cycle',confirmed:true,fetcher:async()=>new Response('{}',{status:503})}),/not enabled/);
});
test('app routes research before model workflow and checks separate query approval',()=>{
 const app=readFileSync(new URL('../App.js',import.meta.url),'utf8');
 const start=app.indexOf('if(researchIntent){');
 const end=app.indexOf('const requestedModel=',start);
 const code=app.slice(start,end);
 assert.match(code,/await ask\('Look up this public topic\?'/);
 assert.match(code,/lookupPublicReference\(\{origin,token,query,language:replyLanguage,confirmed:true/);
 assert.doesNotMatch(code,/streamAirAgent\(|streamAirAnswer\(|modelHistory\.current=rememberAirAnswer/);
 assert.match(app,/Wikipedia excerpts · CC BY-SA 4\.0/);
});
