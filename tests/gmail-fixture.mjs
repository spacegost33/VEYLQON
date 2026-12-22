import assert from 'node:assert/strict';
import { TOKEN_ENDPOINT, SEND_SCOPE } from '../server/core/gmail.js';

export const sendUrl = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

export function mockGoogle(t) {
    const config = {
        GMAIL_SENDER: 'demo.sender@gmail.com', GMAIL_CLIENT_ID: 'test.apps.googleusercontent.com',
        GMAIL_CLIENT_SECRET: 'dummy-client-secret', GMAIL_REFRESH_TOKEN: 'dummy-' + crypto.randomUUID(),
        APP_ORIGIN: 'https://nova-x.example.test'
    };
    const previous = { ...process.env };
    Object.assign(process.env, config);
    const original = globalThis.fetch;
    const fixture = { messages: [], refreshes: 0, calls: 0, config };
    t.after(() => {
        globalThis.fetch = original;
        for (const k of Object.keys(config)) {
            if (previous[k] === undefined) delete process.env[k];
            else process.env[k] = previous[k];
        }
    });
    globalThis.fetch = async (url, opts) => {
        if (String(url).startsWith('http://localhost:') || String(url).startsWith('http://127.0.0.1:'))
            return original(url, opts);
        assert.equal(opts.method, 'POST');
        assert.equal(opts.redirect, 'manual');
        if (url === TOKEN_ENDPOINT) {
            fixture.refreshes++;
            assert.deepEqual(Object.fromEntries(opts.body), {
                client_id: config.GMAIL_CLIENT_ID, client_secret: config.GMAIL_CLIENT_SECRET,
                refresh_token: config.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token'
            });
            if (fixture.onRefresh) return fixture.onRefresh();
            return Response.json({ access_token: 'mock-' + fixture.refreshes, scope: SEND_SCOPE, expires_in: 3600 });
        }
        assert.equal(url, sendUrl);
        fixture.calls++;
        assert.equal(opts.headers.Authorization, 'Bearer mock-' + fixture.refreshes);
        if (fixture.onSend) {
            const result = fixture.onSend();
            if (result) return result;
        }
        const { raw } = JSON.parse(opts.body);
        assert.match(raw, /^[a-zA-Z0-9_-]+$/);
        const mime = Buffer.from(raw, 'base64url').toString('utf8');
        const [headers, content] = mime.split('\r\n\r\n');
        assert.match(headers, /Content-Type: text\/plain; charset=UTF-8/);
        assert.match(headers, /Content-Transfer-Encoding: base64/);
        const fields = Object.fromEntries(headers.split('\r\n').map(h => {
            const i = h.indexOf(': ');
            return [h.slice(0,i), h.slice(i+2)];
        }));
        fixture.messages.push({ from: fields.From, to: fields.To, subject: fields.Subject,
            text: Buffer.from(content, 'base64').toString('utf8') });
        return Response.json({ id: 'fake-id' });
    };
    return fixture;
}
