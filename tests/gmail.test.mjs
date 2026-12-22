import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mockGoogle } from './gmail-fixture.mjs';
import { mailReady, sendMail, SEND_SCOPE, TOKEN_ENDPOINT } from '../server/core/gmail.js';
import { authorize } from '../scripts/setup-gmail.mjs';
import { start } from '../server/index.js';
import { codeHash } from '../server/core/identity.js';

const sample = { to: 'someone+test@example.test', subject: 'VEYLQON', text: 'Hello, Bengaluru! ನಮಸ್ಕಾರ' };
test('configuration requires all four Gmail settings and a canonical HTTPS origin', t => {
    const { config } = mockGoogle(t);
    assert.equal(mailReady(), true);
    for (const [key, value] of Object.entries(config)) {
        delete process.env[key];
        assert.equal(mailReady(), false, key);
        process.env[key] = value;
    }
    for (const url of ['http://example.test', 'https://x.test/path', 'https://x.test/', 'https://x.test:99999']) {
        process.env.APP_ORIGIN = url;
        assert.equal(mailReady(), false);
    }
});

test('Gmail preserves UTF-8 and shares one refresh across concurrent sends', async t => {
    const g = mockGoogle(t);
    await Promise.all([sendMail(sample), sendMail(sample), sendMail(sample)]);
    assert.equal(g.refreshes, 1);
    assert.equal(g.messages.length, 3);
    assert.deepEqual(g.messages[0], { ...sample, from: 'VEYLQON <demo.sender@gmail.com>' });
});

test('Workers never share an in-flight refresh between invocations', async t => {
    const g=mockGoogle(t), previous=process.env.NOVA_WORKER_RUNTIME;
    process.env.NOVA_WORKER_RUNTIME='true';
    t.after(()=>{if(previous===undefined)delete process.env.NOVA_WORKER_RUNTIME;else process.env.NOVA_WORKER_RUNTIME=previous;});
    let release;
    const barrier=new Promise(resolve=>{release=resolve;});
    g.onRefresh=async()=>{if(g.refreshes===3)release();await barrier;return Response.json({access_token:'mock-3',scope:SEND_SCOPE,expires_in:3600});};
    await Promise.all([sendMail(sample),sendMail(sample),sendMail(sample)]);
    assert.equal(g.refreshes,3);
    assert.equal(g.messages.length,3);
    await sendMail(sample);
    assert.equal(g.refreshes,3); // only completed token values are shared
});

test('OAuth and Gmail redirects fail closed without revealing destination or resubmitting', async t => {
    const g=mockGoogle(t),logs=t.mock.method(console,'error',()=>{});
    g.onRefresh=()=>new Response('',{status:302,headers:{Location:'https://host.invalid/private'}});
    await assert.rejects(sendMail(sample),{status:503});
    assert.equal(g.calls,0);
    g.onRefresh=null;
    g.onSend=()=>new Response('',{status:307,headers:{Location:'https://host.invalid/mail'}});
    await assert.rejects(sendMail(sample),{status:503});
    assert.equal(g.calls,1);
    assert.doesNotMatch(JSON.stringify(logs.mock.calls),/host.invalid|dummy-client-secret/);
});

test('reject multi-address and injected headers before submitting any request', async t => {
    const g = mockGoogle(t);
    for (const to of ['a@x.test,b@y.test', 'a,b@x.test', 'a\r\nBcc:b@x.test', 'a@b.test\n', '<a@x.test>']) {
        await assert.rejects(sendMail({ ...sample, to }), { status: 400 });
    }
    await assert.rejects(sendMail({ ...sample, subject: 'Hello\r\nCc: b@x.test' }), { status: 400 });
    assert.equal(g.refreshes, 0);
});

test('retry once on 401, never duplicate a submission on timeout or quota failure', async t => {
    const g = mockGoogle(t);
    t.mock.method(console, 'error', () => {});
    g.onSend = () => g.calls === 1 ? Response.json({}, { status: 401 }) : null;
    await sendMail(sample);
    assert.equal(g.refreshes, 2);
    assert.equal(g.calls, 2);
    g.onSend = () => Response.json({}, { status: 429 });
    await assert.rejects(sendMail(sample), { status: 503 });
    assert.equal(g.calls, 3);
    g.onSend = () => { throw Error('timeout'); };
    await assert.rejects(sendMail(sample), { status: 503 });
    assert.equal(g.calls, 4);
    g.onSend = () => Response.json({}, { status: 401 });
    await assert.rejects(sendMail(sample), { status: 503 });
    assert.equal(g.calls, 6);
});

test('revoked consent fails safely without leaking secrets, then allows a new refresh', async t => {
    const g = mockGoogle(t);
    const logs = t.mock.method(console, 'error', () => {});
    g.onRefresh = () => Response.json({ error: 'invalid_grant', error_description: g.config.GMAIL_CLIENT_SECRET }, { status: 400 });
    await assert.rejects(sendMail(sample), { status: 503, message: 'Email delivery failed. Please try again later.' });
    assert.equal(g.calls, 0);
    assert.deepEqual(logs.mock.calls[0].arguments, ['Gmail API', 'refresh', 400, 'invalid_grant']);
    g.onRefresh = null;
    await sendMail(sample);
    assert.equal(g.refreshes, 2);
});

test('local OAuth uses send-only offline access, state, loopback and S256 PKCE', async t => {
    const client = { client_id: 'test.apps.googleusercontent.com', client_secret: 'dummy' };
    const original = globalThis.fetch;
    t.after(() => { globalThis.fetch = original; });
    let query;
    globalThis.fetch = async (url, opts) => {
        assert.equal(url, TOKEN_ENDPOINT);
        const params = opts.body;
        assert.equal(params.get('redirect_uri'), query.get('redirect_uri'));
        assert.equal(params.get('code'), 'dummy-code');
        assert.equal(params.get('grant_type'), 'authorization_code');
        assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'), query.get('code_challenge'));
        return Response.json({ refresh_token: '1//dummy', scope: SEND_SCOPE });
    };
    const settings = await authorize(client, 'demo.sender@gmail.com', async url => {
        query = new URL(url).searchParams;
        assert.equal(query.get('access_type'), 'offline');
        assert.equal(query.get('scope'), SEND_SCOPE);
        assert.equal(query.get('code_challenge_method'), 'S256');
        assert.equal(query.has('client_secret'), false);
        const callback = query.get('redirect_uri');
        assert.match(callback, /^http:\/\/127\.0\.0\.1:\d+\/$/);
        assert.equal((await original(callback + '?state=wrong&code=fake')).status, 400);
        const response = await original(callback + '?state=' + query.get('state') + '&code=dummy-code');
        assert.equal(response.status, 200);
        assert.doesNotMatch(await response.text(), /dummy|secret/);
    }, 5000);
    assert.equal(settings.GMAIL_REFRESH_TOKEN, '1//dummy');
    await assert.rejects(authorize(client, 'demo.sender@gmail.com', async url => {
        const q = new URL(url).searchParams;
        await original(q.get('redirect_uri') + '?state=' + q.get('state') + '&error=access_denied');
    }, 5000), /No authorization/);
});

async function setup(t) {
    const g = mockGoogle(t);
    const env = process.env;
    const prev = { ...env };
    t.after(() => {
        for (const k of ['SQLITE_PATH', 'NODE_ENV', 'DATABASE_URL', 'REGISTRATION_ENABLED', 'ADMIN_EMAIL']) {
            if (prev[k] === undefined) delete env[k];
            else env[k] = prev[k];
        }
    });
    env.SQLITE_PATH = ':memory:';
    env.NODE_ENV = 'test';
    delete env.DATABASE_URL;
    delete env.ADMIN_EMAIL;
    const app = await start(0);
    t.after(() => app.close());
    // Run production auth gates against the isolated in-memory test database.
    env.NODE_ENV = 'production';
    env.REGISTRATION_ENABLED = 'true';
    async function api(path, data, token) {
        const response = await fetch('http://localhost:' + app.port + '/api/' + path, {
            method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined,
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }
        });
        return { status: response.status, body: await response.json() };
    }
    return { g, api, db: app.db };
}
const input = { name: 'New runner', email: sample.to, username: 'novatest', phone: '+919123456789',
    dob: '1998-01-02', gender: 'Prefer not to say', password: 'long-password-123', confirmPassword: 'long-password-123' };

test('live registration gate, Gmail mobile OTP, resend limits, verified access and one-time use', async t => {
    const { g, api, db } = await setup(t);
    delete process.env.GMAIL_REFRESH_TOKEN;
    assert.equal((await api('session')).body.registration, false);
    assert.equal((await api('mobile/register', input)).status, 403);
    process.env.GMAIL_REFRESH_TOKEN = g.config.GMAIL_REFRESH_TOKEN;
    assert.equal((await api('session')).body.emailDelivery, true);
    const { body } = await api('mobile/register', input);
    assert.equal(body.verificationSent, true);
    assert.equal(body.user.emailRequired, true);
    assert.equal((await api('records', null, body.token)).status, 403);
    assert.equal(g.messages[0].to, input.email);
    const code = g.messages[0].text.match(/\b\d{6}\b/)[0];
    const row = (await db.query('SELECT token,expires FROM nx2_mail_tokens')).rows[0];
    assert.equal(row.token, codeHash(body.user.id,'verify-code',code));
    assert.ok(Math.abs(Date.parse(row.expires) - Date.now() - 300000) < 10000);
    assert.equal((await api('auth/send-verification-code', {}, body.token)).status, 429);
    assert.equal(g.messages.length, 1);
    assert.equal((await api('auth/verify-code', { code }, body.token)).status, 200);
    assert.equal((await api('auth/verify-code', { code }, body.token)).status, 400);
    assert.equal((await api('records', null, body.token)).status, 200);
});

test('unavailable Gmail keeps account gated, removes failed codes and allows a later resend', async t => {
    const { g, api, db } = await setup(t);
    t.mock.method(console, 'error', () => {});
    g.onSend = () => Response.json({}, { status: 403 });
    const { body } = await api('mobile/register', input);
    assert.equal(body.verificationSent, false);
    assert.equal((await db.query('SELECT token FROM nx2_mail_tokens')).rows.length, 0);
    assert.equal((await api('records', null, body.token)).status, 403);
    g.onSend = null;
    await db.query('UPDATE nx2_mobile_code_limits SET last_sent=NULL');
    const results = await Promise.all([1,2].map(() => api('auth/send-verification-code', {}, body.token)));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 429]);
    assert.equal(g.messages.length, 1);
    const { body: reset } = await api('auth/forgot', { email: input.email });
    assert.deepEqual((await api('auth/forgot', { email: 'unused@example.test' })).body, reset);
    assert.deepEqual((await api('auth/forgot', { email: input.email })).body, reset);
    assert.equal(g.messages.length, 2);
    assert.match(g.messages[1].text, /\/#reset-password\//);
});

test('recovery code expires, enforces five attempts and revokes old sessions after one successful use', async t => {
 const {g,api,db}=await setup(t);
 const {body}=await api('mobile/register',input);
 const code=g.messages[0].text.match(/\b\d{6}\b/)[0];
 assert.equal((await api('auth/verify-code',{code},body.token)).status,200);
 const sent=await api('auth/recovery-code',{email:input.email});
 assert.deepEqual(sent.body,(await api('auth/recovery-code',{email:'absent@example.test'})).body);
 assert.equal(sent.body.expiresIn,300);
 const recovery=g.messages.at(-1).text.match(/\b\d{6}\b/)[0],wrong=recovery==='123456'?'123457':'123456';
 const password='new-long-password-123';
 const attempt=code=>api('auth/reset-code',{email:input.email,code,password,confirmPassword:password});
 for(let i=0;i<5;i++)assert.equal((await attempt(wrong)).status,400);
 assert.equal((await attempt(recovery)).status,400);
 await db.query('UPDATE nx2_reset_code_limits SET last_sent=NULL');
 await api('auth/recovery-code',{email:input.email});
 const expired=g.messages.at(-1).text.match(/\b\d{6}\b/)[0];
 await db.query("UPDATE nx2_mail_tokens SET expires='2000-01-01T00:00:00.000Z' WHERE kind='reset-code'");
 assert.equal((await attempt(expired)).status,400);
 await db.query('UPDATE nx2_reset_code_limits SET last_sent=NULL');
 await api('auth/recovery-code',{email:input.email});
 const fresh=g.messages.at(-1).text.match(/\b\d{6}\b/)[0];
 assert.equal((await attempt(fresh)).status,200);
 assert.equal((await attempt(fresh)).status,400);
 assert.equal((await api('records',null,body.token)).status,401);
 assert.equal((await api('mobile/login',{identifier:input.email,password})).status,200);
});
