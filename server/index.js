import {pagesClientIP,pagesOrigin} from './core/pages-bridge.js';
import {sharedLimiter,objectStore,reconcileFiles} from './core/platform.js';
import {createHash as shieldHash} from 'node:crypto';
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './core/db.js';
import { HttpError, assert, readJson } from './core/util.js';
import { getUser, authRoutes, bootstrapAdmin } from './core/auth.js';
import { recordsRoutes } from './core/records.js';
import holidayRoutes, {finishHolidays} from './core/holidays.js';
import notificationRoutes, {dispatchReminders} from './core/notifications.js';
import cloud from './products/cloud/routes.js';
import connect from './products/connect/routes.js';
import meet from './products/meet/routes.js';
import store from './products/store/routes.js';
import developer, { externalApi } from './products/developer/routes.js';
import ai from './products/ai/routes.js';
import ecosystemRoutes from './core/ecosystem.js';
import {getAppReleases} from './core/app-releases.js';
import account from './products/account/routes.js';
import healthRoutes, {routeSchema} from './products/health/routes.js';
import healthSocial, {healthSocialSchema} from './products/health/social.js';
import athletes, {athleteSchema} from './products/health/athletes.js';
import globalEvents,{globalSchema} from './products/health/global.js';
import healthInbox, {healthInboxSchema} from './products/health/inbox.js';
import healthCoach, {healthCoachSchema} from './products/health/coach.js';
import healthCalendar, {healthCalendarSchema} from './products/health/calendar.js';
import healthSafety, {healthSafetySchema} from './products/health/safety.js';
import healthImports, {healthImportsSchema} from './products/health/imports.js';
import healthPrivacy, {healthPrivacySchema} from './products/health/privacy.js';
import healthClubs, {healthClubsSchema,expireUnqualifiedClubs} from './products/health/clubs.js';
import admin from './products/admin/routes.js';
import {paymentCapabilities} from '../web/core/payment-model.js';
const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;
const root = fileURLToPath(new URL('../web/', import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon' };
const rates = new Map();
function localRate(key, max, windowMs) { const time = Date.now(), r = rates.get(key); if (!r || r.until < time) {
    rates.set(key, { count: 1, until: time + windowMs });
    return;
} assert(++r.count <= max, 'Too many requests, try later', 429); }
const cleaner = setInterval(() => { for (const [k, r] of rates)
    if (r.until < Date.now())
        rates.delete(k); }, 60000);
cleaner.unref();
export async function start(port = Number(process.env.PORT || 3000)) {
    const db = await openDb();
    await bootstrapAdmin(db);
    await healthSocialSchema(db);
    await routeSchema(db);
    await athleteSchema(db);
    await healthInboxSchema(db);
    await globalSchema(db);
    await healthCoachSchema(db);
    await healthCalendarSchema(db);
    await healthSafetySchema(db);
    await healthImportsSchema(db);
    await healthPrivacySchema(db);
    await healthClubsSchema(db);
    if(process.env.NOVA_JOBS!=='off')await expireUnqualifiedClubs(db);
    const limiter=await sharedLimiter(process.env.REDIS_URL,localRate), rate=limiter.check;
    const storage=await objectStore();
    let mirroring;
    function mirror(){
      if(storage&&!mirroring)mirroring=reconcileFiles(db,storage).catch(()=>console.warn('Object mirror pending retry')).finally(()=>{mirroring=null});
    }
    const enableJobs=process.env.NOVA_JOBS!=='off';
    const server = http.createServer(async (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
        res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://www.youtube.com https://s.ytimg.com 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com; worker-src 'self' blob:; object-src 'none'; frame-src https://www.youtube.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
        res.setHeader('Cross-Origin-Resource-Policy','same-origin');
        res.setHeader('X-Permitted-Cross-Domain-Policies','none');
        if(process.env.NODE_ENV==='production') res.setHeader('Strict-Transport-Security','max-age=31536000');
        const send = (data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); return true; };
        try {
            const url = new URL(req.url, 'http://local'), path = decodeURIComponent(url.pathname), method = req.method;
            if(path.split('/').some(x=>x.startsWith('.')&&x!=='.well-known')||/\.(jks|keystore|pem|p12|sqlite|env|log|bak)$/i.test(path))return send({error:'Not found'},404);
            if(path==='/live')return send({status:'ok'});
            if(path==='/ready'){
                if(limiter.ready&&!limiter.ready())return send({status:'starting'},503);
                await db.query('SELECT 1');return send({status:'ok'});
            }
            if (path === '/health') {
                pagesClientIP(req);
                await db.query('SELECT 1');
                return send({ status: 'ok', database: db.dialect, version });
            }
            if (path.startsWith('/api/')) {
                const pagesIP = pagesClientIP(req);
                const ip = pagesIP || ((process.env.RENDER === 'true' || process.env.NOVA_TRUST_LAST_PROXY==='true') ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() : req.socket.remoteAddress);
                await rate('ip:' + ip, 300, 60000);
                if (!['GET', 'HEAD'].includes(method)) {
                    const origin = req.headers.origin;
                    if (origin) {
                        const expected = process.env.APP_ORIGIN || `${process.env.NODE_ENV === 'production' ? 'https' : 'http'}://${req.headers.host}`;
                        assert(origin === expected || (pagesIP && origin === pagesOrigin), 'Cross-origin request rejected', 403);
                    }
                    assert(req.headers['sec-fetch-site'] !== 'cross-site', 'Cross-site request rejected', 403);
                }
                if (['/api/login','/api/register','/api/mobile/login','/api/mobile/register','/api/auth/forgot','/api/auth/reset','/api/auth/verify-email','/api/auth/send-verification','/api/auth/verify-code','/api/auth/send-verification-code'].includes(path))
                    await rate('auth:' + ip, 15, 900000);
                if (path==='/api/auth/recovery-code') await rate('recovery:'+ip, 12, 900000);
                if (path==='/api/auth/reset-code') await rate('reset-code:'+ip, 20, 900000);
                if(path==='/api/app-releases'&&method==='GET')return send(await getAppReleases());
                const user = await getUser(db, req), ctx = { db, store:storage, req, res, path, method, url, user, send, body: async () => {
                    const auth=/^\/api\/(auth\/|(?:mobile\/)?(?:register|login)$)/.test(path);
                    const data=await readJson(req,auth?65536:undefined);
                    if(auth){
                        const account=String(data.identifier??data.email??user?.id??'').trim().toLowerCase().replace(/^@/,'');
                        if(account)await rate('identity:'+path+':'+shieldHash('sha256').update(account).digest('hex'),12,900000);
                    }
                    return data;
                } };
                if (await externalApi(ctx))
                    return;
                if (await authRoutes(ctx))
                    return;
                assert(user, 'Sign in required', 401);
                if(user.emailRequired&&!user.emailVerified)assert(path.startsWith('/api/account/'),'Verify your email before using NOVA services',403);
                if(path==='/api/pay/capabilities'&&method==='GET')return send(paymentCapabilities());
                if(path==='/api/records'&&method==='GET')await finishHolidays(db);
                if(path==='/api/notifications/test') await rate('push-test:'+user.id,3,60000);
                if (path === '/api/ai/chat' || (method==='POST'&&path.startsWith('/api/health/coach/conversations/')&&path.endsWith('/turns')))
                    await rate('ai:' + user.id, 8, 60000);
                for (const handler of [globalEvents, healthPrivacy, healthImports, healthSafety, healthCalendar, healthCoach, healthInbox, athletes, healthClubs, healthRoutes, healthSocial, ecosystemRoutes, holidayRoutes, notificationRoutes, recordsRoutes, cloud, connect, meet, store, developer, ai, account, admin])
                    if (await handler(ctx))
                        return;
                throw new HttpError(404, 'Endpoint not found');
            }
            assert(['GET', 'HEAD'].includes(method), 'Method not allowed', 405);
            if(path==='/vendor/jsqr.js'){let bytes;try{bytes=await readFile(new URL('../node_modules/jsqr/dist/jsQR.js',import.meta.url));}catch{throw new HttpError(503,'QR software decoder unavailable');}res.writeHead(200,{'Content-Type':mime['.js'],'Cache-Control':'public, max-age=86400'});res.end(method==='HEAD'?undefined:bytes);return;}
            const target = resolve(root, '.' + (path === '/' ? '/index.html' : path));
            assert(target.startsWith(root.endsWith(sep) ? root : root + sep), 'Invalid path', 404);
            let file = target;
            try {
                assert((await stat(file)).isFile(), 'File not found', 404);
            }
            catch {
                throw new HttpError(404, 'File not found');
            }
            ;
            const bytes = await readFile(file);
            res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Cache-Control': path === '/sw.js' ? 'no-cache' : 'no-cache' });
            res.end(method === 'HEAD' ? undefined : bytes);
        }
        catch (e) {
            if (!res.headersSent)
                send({ error: e.status ? e.message : 'Internal server error' }, e.status || 500);
            else
                res.end();
            if (!e.status)
                console.error('Request failed:', e.code || 'internal');
        }
    });
    server.requestTimeout = 60000;
    await new Promise((r, j) => { server.once('error', j); server.listen(port, '0.0.0.0', r); });
    server.requestTimeout=60000;
    server.headersTimeout=15000;
    let job=null;const runJobs=()=>{if(!enableJobs||job)return;mirror();job=(async()=>{await finishHolidays(db);await dispatchReminders(db);})().catch(e=>console.error('Background job:',e.message)).finally(()=>{job=null;});};
    const scheduler=setInterval(runJobs,30000);scheduler.unref();
    // Club founding deadlines must be enforced without requiring an API request or restart.
    let clubExpiryJob=null;
    const expireClubs=()=>{if(!enableJobs||clubExpiryJob)return;clubExpiryJob=expireUnqualifiedClubs(db).catch(e=>console.error('Club expiry job:',e.message)).finally(()=>{clubExpiryJob=null;});};
    const clubExpiryScheduler=setInterval(expireClubs,60000);clubExpiryScheduler.unref();
    return { server, db, port: server.address().port, close: async () => { clearInterval(scheduler); clearInterval(clubExpiryScheduler); await new Promise(r => server.close(r)); if(job)await job; if(clubExpiryJob)await clubExpiryJob; if(mirroring)await mirroring;storage?.close();await limiter.close();await db.close(); } };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const app = await start();
    console.log(`NOVA-X listening on ${app.port} (${app.db.dialect})`);
    for (const sig of ['SIGTERM', 'SIGINT'])
        process.once(sig, async () => { await app.close(); process.exit(0); });
}
