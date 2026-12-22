import {deploymentSetting} from '../../cloudflare/origins.js';
import { HttpError, assert } from './util.js';

export const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const SEND_ENDPOINT = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const timeout = 10000;

// Accept a single plain mailbox, never a display name, list, or extra MIME headers.
export function validMailbox(address) {
    if (typeof address !== 'string' || address.length > 254 || /[\r\n]/.test(address)) return false;
    const parts = address.split('@');
    if (parts.length !== 2) return false;
    const [local, domain] = parts;
    return local.length <= 64 && /^[A-Za-z0-9!#$%&'*+\/=?^_{|}~.-]+$/.test(local)
        && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..')
        && domain.includes('.') && domain.split('.').every(part =>
            /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
}

function credentials() {
    const { GMAIL_SENDER: sender, GMAIL_CLIENT_ID: client_id,
        GMAIL_CLIENT_SECRET: client_secret, GMAIL_REFRESH_TOKEN: refresh_token } = process.env;
    if (!validMailbox(sender) || ![client_id, client_secret, refresh_token].every(
        v => v && /^[\x21-\x7e]+$/.test(v))) return null;
    return { sender, client_id, client_secret, refresh_token };
}

export function mailReady() {
    const origin = process.env.APP_ORIGIN;
    try {
        return !!credentials() && /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin)
            && new URL(origin).origin === origin;
    } catch { return false; }
}

function failure(step, status, reason) {
    // No raw error bodies, recipient addresses, OAuth credentials, codes or links in logs.
    const safe = ['invalid_client', 'invalid_grant', 'invalid_scope', 'access_denied',
        'insufficientPermissions', 'accessNotConfigured', 'dailyLimitExceeded',
        'rateLimitExceeded', 'userRateLimitExceeded'].includes(reason) ? reason : '';
    console.error('Gmail API', step, status || 'network error', safe);
    throw new HttpError(503, 'Email delivery failed. Please try again later.');
}

async function post(url, headers, body, step) {
    let response, data;
    try {
        response = await fetch(url, { method: 'POST', headers, body, redirect: 'manual',
            signal: AbortSignal.timeout(timeout) });
        data = await response.json().catch(() => null);
    } catch (error) {
        const name = ['TypeError', 'AbortError', 'TimeoutError', 'Error'].includes(error?.name) ? error.name : 'UnknownError';
        console.error('GMAIL_NETWORK_DIAGNOSTIC', step, name);
        failure(step);
    }
    // 'manual' works even on older Cloudflare compatibility dates, unlike
    // redirect:'error'. Never follow redirects carrying credentials or mail.
    if (response.status >= 300 && response.status < 400) failure(step, response.status);
    if (response.status === 401 && step === 'send') return null;
    if (!response.ok || !data) failure(step, response.status, data?.error?.errors?.[0]?.reason ?? data?.error);
    return data;
}

// One refresh in flight per credential set. Never persist access tokens.
let cache;
async function accessToken(config) {
    const { client_id, client_secret, refresh_token } = config;
    if (!cache || cache.config.client_id !== client_id || cache.config.client_secret !== client_secret
        || cache.config.refresh_token !== refresh_token || cache.config.sender !== config.sender) {
        cache = { config, until: 0 };
    }
    const entry = cache;
    if (entry.until > Date.now()) return entry.token;
    const refresh = () => {
        const body = new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' });
        return post(TOKEN_ENDPOINT, { 'Content-Type': 'application/x-www-form-urlencoded' }, body, 'refresh')
            .then(data => {
                if (!data.access_token || !(Number(data.expires_in) > 0)
                    || (data.scope && !data.scope.split(' ').includes(SEND_SCOPE))) failure('refresh', 'invalid token response');
                entry.token = data.access_token;
                entry.until = Date.now() + (data.expires_in - 60) * 1000;
                return entry.token;
            });
    };
    // Workers cannot share pending cross-invocation I/O promises. Completed
    // token/expiry strings are safe to reuse. Preserve Node's deduplication.
    if (['true',null].includes(deploymentSetting(process.env,'WORKER_RUNTIME'))) return refresh();
    if (!entry.pending) entry.pending = refresh().finally(() => { entry.pending = null; });
    return entry.pending;
}

function encodeMessage(sender, to, subject, text) {
    assert(validMailbox(to), 'Invalid email');
    assert(typeof subject === 'string' && /^[\x20-\x7e]{1,120}$/.test(subject), 'Invalid subject');
    const content = Buffer.from(text, 'utf8').toString('base64').match(/.{1,76}/g).join('\r\n');
    const mime = [
        'From: VEYLQON <' + sender + '>', 'To: ' + to, 'Subject: ' + subject,
        'Date: ' + new Date().toUTCString(), 'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', content, ''
    ].join('\r\n');
    return Buffer.from(mime).toString('base64url');
}

export async function sendMail({ to, subject, text }) {
    const config = credentials();
    assert(config, 'Email delivery is not configured', 503);
    const body = JSON.stringify({ raw: encodeMessage(config.sender, to, subject, text) });
    for (let attempt = 0; attempt < 2; attempt++) {
        const token = await accessToken(config);
        const result = await post(SEND_ENDPOINT, {
            Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'
        }, body, 'send');
        if (result?.id) return;
        if (result) failure('send', 'missing message id');
        // Retry only on an explicit 401. A timeout may already have delivered the message.
        if (cache?.token === token) cache.until = 0;
    }
    failure('send', 401);
}
