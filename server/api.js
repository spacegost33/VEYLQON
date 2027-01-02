import {deploymentSetting,trustedPagesRequestOrigin} from '../cloudflare/origins.js';
import {pagesClientIP,configuredPagesOrigin} from './core/pages-bridge.js';
import {createHash as shieldHash} from 'node:crypto';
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
import {managedAirQuota} from './products/ai/veylqon-provider.js';
import airDayPlan from './products/life/air-day-plan.js';
import ecosystemRoutes from './core/ecosystem.js';
import {getAppReleases} from './core/app-releases.js';
import account from './products/account/routes.js';
import healthRoutes, {routeSchema} from './products/health/routes.js';
import healthSocial, {healthSocialSchema} from './products/health/social.js';
import athletes, {athleteSchema} from './products/health/athletes.js';
import globalEvents,{globalSchema} from './products/health/global.js';
import healthInbox, {healthInboxSchema} from './products/health/inbox.js';
import fitvynConsumer from './products/health/fitvyn-consumer.js';
import fitvynRoutes from './products/health/fitvyn-membership.js';
import healthCoach, {healthCoachSchema} from './products/health/coach.js';
import healthCalendar, {healthCalendarSchema} from './products/health/calendar.js';
import healthSafety, {healthSafetySchema} from './products/health/safety.js';
import healthImports, {healthImportsSchema} from './products/health/imports.js';
import healthPrivacy, {healthPrivacySchema} from './products/health/privacy.js';
import healthClubs, {healthClubsSchema,expireUnqualifiedClubs} from './products/health/clubs.js';
import admin from './products/admin/routes.js';
import skilqon from './products/learn/skilqon.js';
import {paymentCapabilities} from '../web/core/payment-model.js';

export async function dispatch({db,storage,req,res,send,sendStream,path,url,method,rate,clientIP,airPython,media,sendMedia}) {
    if (path.startsWith('/api/')) {
        const pagesIP = pagesClientIP(req);
        const ip = pagesIP || clientIP || ((process.env.RENDER === 'true' || deploymentSetting(process.env,'TRUST_LAST_PROXY')==='true') ? (req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() : req.socket.remoteAddress);
        await rate('ip:' + ip, 300, 60000);
        if (!['GET', 'HEAD'].includes(method)) {
            const origin = req.headers.origin;
            if (clientIP && origin) assert(pagesIP && trustedPagesRequestOrigin(origin,configuredPagesOrigin(),path), 'Cross-origin request rejected',403);
            if (origin) {
                const expected = process.env.APP_ORIGIN || `${process.env.NODE_ENV === 'production' ? 'https' : 'http'}://${req.headers.host}`;
                assert(origin === expected || (pagesIP && trustedPagesRequestOrigin(origin,configuredPagesOrigin(),path)), 'Cross-origin request rejected', 403);
            }
            assert(req.headers['sec-fetch-site'] !== 'cross-site', 'Cross-site request rejected', 403);
        }
        if (['/api/login','/api/register','/api/mobile/login','/api/mobile/register','/api/auth/forgot','/api/auth/reset','/api/auth/verify-email','/api/auth/send-verification','/api/auth/verify-code','/api/auth/send-verification-code'].includes(path))
            await rate('auth:' + ip, 15, 900000);
        if (path==='/api/auth/recovery-code') await rate('recovery:'+ip, 12, 900000);
        if (path==='/api/auth/reset-code') await rate('reset-code:'+ip, 20, 900000);
        if(path==='/api/app-releases'&&method==='GET')return send(await getAppReleases());
        const user = await getUser(db, req), ctx = { db, store:storage, req, res, path, method, url, user, send, sendStream, airPython, media, sendMedia, rate, body: async () => {
            const auth=/^\/api\/(auth\/|(?:mobile\/)?(?:register|login)$)/.test(path);
            const data=await readJson(req,(path==='/api/ai/air-workflows'||path==='/api/skilqon/trainer/evidence'||path==='/api/skilqon/trainer/portrait'||path==='/api/skilqon/learner/attachments'||/^\/api\/skilqon\/bookings\/[a-f0-9-]+\/(messages|followup)$/.test(path)||/^\/api\/skilqon\/trainer\/courses\/[a-f0-9-]+\/assets$/.test(path))?1600000:auth?65536:['/api/ai/air-agent','/api/ai/air-agent/execute'].includes(path)?32768:['/api/ai/life-draft','/api/ai/air-intent','/api/ai/air-answer-stream','/api/ai/air-agent/plan','/api/ai/air-research','/api/ai/air-memory','/api/ai/air-workflows/plan'].includes(path)?8192:undefined);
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
        if(user.emailRequired&&!user.emailVerified)assert(path.startsWith('/api/account/'),'Verify your email before using VEYLQON services',403);
        if(path==='/api/pay/capabilities'&&method==='GET')return send(paymentCapabilities());
        if(path==='/api/records'&&method==='GET')await finishHolidays(db);
        if(path==='/api/notifications/test') await rate('push-test:'+user.id,3,60000);
        if (['/api/ai/chat','/api/ai/life-draft','/api/ai/air-intent','/api/ai/air-answer-stream','/api/ai/air-agent','/api/ai/air-agent/execute','/api/ai/air-agent/plan'].includes(path) || (method==='POST'&&path.startsWith('/api/health/coach/conversations/')&&path.endsWith('/turns')))
            await rate('ai:' + user.id, 8, 60000);
        if(path.startsWith('/api/ai/air-workflows'))await rate('air-workflows:'+user.id,45,60000);
        if(path==='/api/ai/air-memory')await rate('air-memory:'+user.id,30,60000);
        if(path==='/api/ai/air-research'&&method==='POST'){
            await rate('air-research:'+user.id,6,60000);
            await rate('air-research:site',30,60000);
        }
        const managedQuota=managedAirQuota();
        if(managedQuota&&method==='POST'&&(['/api/ai/chat','/api/ai/life-draft','/api/ai/air-intent','/api/ai/air-answer-stream','/api/ai/air-agent','/api/ai/air-agent/plan'].includes(path)||(path.startsWith('/api/health/coach/conversations/')&&path.endsWith('/turns')))){
            assert(managedQuota.global>0&&managedQuota.perUser>0,'Managed AIR quota is not configured',503);
            await rate('air-cloud:user:'+user.id,managedQuota.perUser,86400000);
            await rate('air-cloud:global',managedQuota.global,86400000);
        }
        for (const handler of [globalEvents, fitvynConsumer, healthPrivacy, healthImports, healthSafety, healthCalendar, fitvynRoutes, healthCoach, healthInbox, athletes, healthClubs, healthRoutes, healthSocial, ecosystemRoutes, holidayRoutes, notificationRoutes, airDayPlan, skilqon, recordsRoutes, cloud, connect, meet, store, developer, ai, account, admin])
            if (await handler(ctx))
                return;
        throw new HttpError(404, 'Endpoint not found');
    }
}
