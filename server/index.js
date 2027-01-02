import {deploymentSetting} from '../cloudflare/origins.js';
import {dispatch} from './api.js';
import {pagesClientIP,pagesOrigin} from './core/pages-bridge.js';
import {sharedLimiter,objectStore,reconcileFiles} from './core/platform.js';
import {createHash as shieldHash} from 'node:crypto';
import http from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './core/db.js';
import { HttpError, assert, readJson } from './core/util.js';
import { getUser, authRoutes, bootstrapAdmin } from './core/auth.js';
import { recordsRoutes } from './core/records.js';
import holidayRoutes, {finishHolidays} from './core/holidays.js';
import notificationRoutes, {dispatchReminders} from './core/notifications.js';
import {runScheduledWorkflows} from './products/ai/air-workflows.js';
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
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ico': 'image/x-icon' };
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
    if(!['off',null].includes(deploymentSetting(process.env,'JOBS')))await expireUnqualifiedClubs(db);
    const limiter=await sharedLimiter(process.env.REDIS_URL,localRate), rate=limiter.check;
    const storage=await objectStore();
    let mirroring;
    function mirror(){
      if(storage&&!mirroring)mirroring=reconcileFiles(db,storage).catch(()=>console.warn('Object mirror pending retry')).finally(()=>{mirroring=null});
    }
    const enableJobs=!['off',null].includes(deploymentSetting(process.env,'JOBS'));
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
        const sendStream=async body=>{
            res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'});
            res.flushHeaders();
            // The Node stream adapter cancels the original ReadableStream when
            // the peer disconnects. The stream cancels its upstream inference.
            await pipeline(Readable.fromWeb(body),res).catch(()=>{});
            return true;
        };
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
            if(path.startsWith('/api/')) return await dispatch({db,storage,req,res,send,sendStream,path,url,method,rate});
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
    let job=null;const runJobs=()=>{if((!enableJobs&&process.env.VEYLQON_AIR_WORKFLOW_JOBS_ENABLED!=='true')||job)return;mirror();job=(async()=>{if(enableJobs){await finishHolidays(db);await dispatchReminders(db);}await runScheduledWorkflows(db);})().catch(e=>console.error('Background job:',e.message)).finally(()=>{job=null;});};
    const scheduler=setInterval(runJobs,30000);scheduler.unref();
    // Club founding deadlines must be enforced without requiring an API request or restart.
    let clubExpiryJob=null;
    const expireClubs=()=>{if(!enableJobs||clubExpiryJob)return;clubExpiryJob=expireUnqualifiedClubs(db).catch(e=>console.error('Club expiry job:',e.message)).finally(()=>{clubExpiryJob=null;});};
    const clubExpiryScheduler=setInterval(expireClubs,60000);clubExpiryScheduler.unref();
    return { server, db, port: server.address().port, close: async () => { clearInterval(scheduler); clearInterval(clubExpiryScheduler); await new Promise(r => server.close(r)); if(job)await job; if(clubExpiryJob)await clubExpiryJob; if(mirroring)await mirroring;storage?.close();await limiter.close();await db.close(); } };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const app = await start();
    console.log(`VEYLQON listening on ${app.port} (${app.db.dialect})`);
    for (const sig of ['SIGTERM', 'SIGINT'])
        process.once(sig, async () => { await app.close(); process.exit(0); });
}
