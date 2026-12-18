// Run only on the operator's device. No OAuth callback is exposed on the NOVA-X server.
import { randomBytes, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { parseEnv } from 'node:util';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile, rename, unlink, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { SEND_SCOPE, TOKEN_ENDPOINT, sendMail, validMailbox } from '../server/core/gmail.js';

const output = join(homedir(), '.config', 'nova-x', 'gmail.env');
const random = () => randomBytes(32).toString('base64url');
const safe = value => typeof value === 'string' && /^[a-zA-Z0-9._~+/=-]+$/.test(value);
const problem = message => { throw new Error(message); };

export async function authorize(client, sender, openBrowser, timeoutMs = 300000) {
    if (!client || !safe(client.client_id) || !client.client_id.endsWith('.apps.googleusercontent.com')
        || !safe(client.client_secret)) problem('Use the downloaded Google Desktop app OAuth JSON with a client ID and secret.');
    if (!validMailbox(sender) || !sender.endsWith('@gmail.com')) problem('Enter the Gmail address you will authorize.');
    const verifier = random(), state = random();
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const server = createServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const host = '127.0.0.1:' + server.address().port;
    const redirect_uri = 'http://' + host + '/';
    let timer;
    try {
        const code = await new Promise((resolveCode, reject) => {
            let finished = false;
            timer = setTimeout(() => reject(new Error('Timed out. Run setup again.')), timeoutMs);
            server.on('request', (req, res) => {
                const reply = (status, text) => {
                    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
                        'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'", Connection: 'close' });
                    res.end(text);
                };
                if (finished || req.method !== 'GET' || req.headers.host !== host || !req.url.startsWith('/?'))
                    return reply(404, 'No setup request here.');
                const q = new URLSearchParams(req.url.slice(2));
                if (q.get('state') !== state) return reply(400, 'Invalid state. Use the original authorization link.');
                finished = true;
                if (q.get('error') || !q.get('code')) {
                    reply(400, 'Authorization declined. Return to Termux.');
                    reject(new Error('No authorization. Check the selected Google account and the test user list.'));
                    return;
                }
                reply(200, 'Google responded. Close this tab and return to Termux to check the result.');
                resolveCode(q.get('code'));
            });
            const query = new URLSearchParams({
                client_id: client.client_id, redirect_uri, response_type: 'code', scope: SEND_SCOPE,
                state, access_type: 'offline', prompt: 'consent', login_hint: sender,
                code_challenge_method: 'S256', code_challenge: challenge
            });
            Promise.resolve(openBrowser('https://accounts.google.com/o/oauth2/v2/auth?' + query)).catch(reject);
        });
        const response = await fetch(TOKEN_ENDPOINT, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: client.client_id, client_secret: client.client_secret,
                redirect_uri, code, grant_type: 'authorization_code', code_verifier: verifier }),
            redirect: 'error', signal: AbortSignal.timeout(20000)
        });
        const result = await response.json();
        if (!response.ok || !safe(result.refresh_token)) problem('Google did not issue a refresh token. Check the client and grant offline access again.');
        if (result.scope && !result.scope.split(' ').includes(SEND_SCOPE)) problem('Gmail sending permission was not granted.');
        return { GMAIL_SENDER: sender, GMAIL_CLIENT_ID: client.client_id,
            GMAIL_CLIENT_SECRET: client.client_secret, GMAIL_REFRESH_TOKEN: result.refresh_token };
    } finally {
        clearTimeout(timer);
        server.close();
        server.closeIdleConnections();
    }
}

function openBrowser(url) {
    console.log('Approve sending only for your own NOVA-X project and the intended Gmail account.');
    console.log('Keep Termux running. If your browser does not open, use this URL on the same device.\n' + url);
    spawnSync('termux-open-url', [url], { stdio: 'ignore', timeout: 5000 });
}

async function main(args) {
    if (args.length === 1 && args[0] === '--test') {
        // Use the same refresh and send paths as Render. The only test recipient is the operator.
        const config = parseEnv(await readFile(output, 'utf8'));
        for (const key of ['GMAIL_SENDER', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN']) {
            if (!config[key]) problem('Missing setting in the local gmail.env file.');
            process.env[key] = config[key];
        }
        await sendMail({ to: process.env.GMAIL_SENDER, subject: 'NOVA-X Gmail API test',
            text: 'NOVA-X can submit messages through Gmail. Check the From address before enabling registration.' });
        console.log('Gmail accepted the test. Confirm the sender and delivery in your support inbox.');
        return;
    }
    const replace = args.includes('--replace');
    const [sender, path = join(homedir(), 'storage', 'downloads', 'nova-gmail.json')] =
        args.filter(arg => arg !== '--replace');
    if (!sender) problem('Usage: node scripts/setup-gmail.mjs sender@gmail.com [path-to-credentials.json] [--replace]');
    const exists = await access(output).then(() => true, () => false);
    if (exists && !replace) problem('A local Gmail setup exists. Use --test to test or --replace to authorize again.');
    let client;
    try { client = JSON.parse(await readFile(path, 'utf8')).installed; }
    catch { problem('Cannot read OAuth JSON. Check the downloaded filename and Termux storage access.'); }
    const credentials = await authorize(client, sender.toLowerCase(), openBrowser);
    await mkdir(dirname(output), { recursive: true, mode: 0o700 });
    const temp = output + '.' + random();
    await writeFile(temp, Object.entries(credentials).map(([k,v]) => k + '=' + v + '\n').join(''),
        { flag: 'wx', mode: 0o600 });
    try { await rename(temp, output); }
    catch (error) { await unlink(temp); throw error; }
    console.log('Saved four private settings to ~/.config/nova-x/gmail.env outside your repository.');
    console.log('To send a test to yourself, run node scripts/setup-gmail.mjs --test');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main(process.argv.slice(2)).catch(error => {
        console.error('Gmail setup failed.', error.message);
        process.exitCode = 1;
    });
}
