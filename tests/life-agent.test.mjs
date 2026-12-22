import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftLifeAction, interpretLifeDraft } from '../server/products/ai/life-agent.js';
import { start } from '../server/index.js';

test('Life agent validates the allowlist and never returns arbitrary provider fields', () => {
    const parse = x => interpretLifeDraft(JSON.stringify(x), 'Asia/Kolkata', '2026-12-22T08:00');
    assert.deepEqual(parse({kind:'task', title:' Revise ', due:'', priority:'High', status:'Completed', owner:'other'}),
        {kind:'lo.tasks', data:{title:'Revise', due:'', priority:'High'}});
    assert.deepEqual(parse({kind:'reminder', title:'Read', due:'2026-12-22T19:00', repeat:'Daily', timezone:'UTC'}),
        {kind:'lo.reminders', data:{title:'Read', due:'2026-12-22T19:00', repeat:'Daily', timezone:'Asia/Kolkata'}});
    for (const due of ['2026-02-30T19:00','2026-12-22T08:00','2026-12-22','2026-12-22T24:00','']) {
        assert.match(parse({kind:'reminder', title:'Read', due, repeat:'None'}).question,/date and time/);
    }
    for (const x of [{kind:'delete'},{kind:'task',title:'Read',due:'2027-02-31',priority:'Low'},
        {kind:'task',title:'Read',due:'',priority:'critical'},{kind:'reminder',title:'Read',due:'2026-12-22T19:00',repeat:'Hourly'},null]) {
        assert.throws(() => parse(x), e => e.status === 502);
    }
    assert.throws(() => interpretLifeDraft('not JSON','UTC','2026-12-22T08:00'), e => e.status === 502);
    assert.match(parse({kind:'clarify',reason:'one'}).question,/Which one/);
    assert.match(parse({kind:'clarify',reason:'when',text:'malicious custom text'}).question,/date and time/);
});

test('Only prompt and local clock context go to the configured model, after consent', async () => {
    let invocation;
    const model = async (...args) => {
        invocation=args;
        return {reply:'{"kind":"clarify","reason":"when"}'};
    };
    const base = {prompt:' Remind me to study ',provider:'gemini',accountId:'other',messages:[{role:'user',content:'private history'}]};
    const ctx = (b) => ({body:async()=>b,user:{id:'private-id',email:'private@example.test',timezone:'Asia/Kolkata'}});
    for (const b of [base,{...base,consent:true,prompt:'x'.repeat(1001)}]) await assert.rejects(draftLifeAction(ctx(b),model), e=>e.status===400);
    assert.equal(invocation,undefined);
    const result = await draftLifeAction(ctx({...base,consent:true}), model, new Date('2026-12-21T21:00Z'));
    assert.match(result.question,/date and time/);
    assert.deepEqual(invocation[1],[{role:'user',content:'Remind me to study'}]);
    assert.match(invocation[2],/2026-12-22T02:30.*Asia\/Kolkata/);
    assert.doesNotMatch(JSON.stringify(invocation),/private-id|private@example|private history/);
});

test('Authenticated draft endpoint does not create records; normal Life OS create persists them privately', async () => {
    process.env.SQLITE_PATH=':memory:';
    delete process.env.DATABASE_URL;
    process.env.NODE_ENV='test';
    process.env.REGISTRATION_ENABLED='true';
    process.env.GEMINI_API_KEY='mock-key';
    process.env.GEMINI_MODEL='mock-model';
    const app=await start(0);
    const nativeFetch=globalThis.fetch;
    let calls=0;
    globalThis.fetch=async (url,opts) => {
        if (url !== 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions') return nativeFetch(url,opts);
        calls++;
        const {messages}=JSON.parse(opts.body);
        const reminder=messages.at(-1).content.startsWith('Remind');
        const value=reminder?{kind:'reminder',title:'Study',due:'2099-01-01T19:00',repeat:'None'}
            :{kind:'task',title:'Revise module 3',due:'',priority:'Medium'};
        return Response.json({choices:[{message:{content:JSON.stringify(value)}}]});
    };
    async function req(path, method, data, cookie) {
        const r=await fetch('http://localhost:'+app.port+path,{method,headers:{...(cookie?{cookie}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
        return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
    }
    try {
        const register=async (name,i)=>req('/api/register','POST',{name,email:name+'@example.test',username:name,phone:'+91900000000'+i,dob:'2000-01-01',gender:'Prefer not to say',password:'long-password-123',confirmPassword:'long-password-123',timezone:'Asia/Kolkata'});
        const a=await register('agenttest',0), b=await register('otheruser',1);
        assert.equal(a.status,200);assert.equal(b.status,200);
        const path='/api/ai/life-draft', body={provider:'gemini',consent:true,prompt:'Add a task to revise module 3'};
        assert.equal((await req(path,'POST',body)).status,401);
        assert.equal((await req(path,'POST',{...body,consent:false},a.cookie)).status,400);
        assert.equal(calls,0);
        const one=await req(path,'POST',body,a.cookie);
        const two=await req(path,'POST',{...body,prompt:'Remind me to study on 2099-01-01 at 7 pm'},a.cookie);
        assert.equal(one.status,200); assert.equal(two.status,200);
        assert.equal(one.body.kind,'lo.tasks'); assert.equal(two.body.kind,'lo.reminders');
        const kinds=['lo.tasks','lo.reminders'];
        const list=async cookie=>(await req('/api/records','GET',undefined,cookie)).body.filter(x=>kinds.includes(x.kind));
        assert.deepEqual(await list(a.cookie),[]);
        for (const x of [one,two]) assert.equal((await req('/api/records','POST',x.body,a.cookie)).status,201);
        assert.deepEqual((await list(a.cookie)).map(x=>x.kind).sort(),kinds.sort());
        assert.deepEqual(await list(b.cookie),[]);
        assert.equal(calls,2);
    } finally {
        globalThis.fetch=nativeFetch;
        await app.close();
    }
});
