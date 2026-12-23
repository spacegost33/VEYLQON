import {otpFusion} from './core/otp-fusion.js';
import {openAir, setAirAccount} from './core/air.js';
import {activityRecorder} from './core/activity-session.js';
import {activeActivityBar} from './products/health/activity.js';
import {lifeDownloadActions,lifeDownloadPanel,productDownloadActions,watchMarketplaceCatalog} from './core/app-downloads.js';
import {marketplaceListings} from './core/marketplace.js';
import {webProduct,webRoute,serviceForRecord} from './core/ecosystem-model.js';
import {serviceOverview} from './core/ecosystem-view.js';
import {mineralNav,hubSection,serviceCatalog,catalogDetail,airLanding,assistantSettings} from './core/mineral-hub.js';
import {pollAlerts,clearAlertState} from './core/notifications.js';
import { el, $, box, row, card, grid, btn, h2, muted, notice, input, select, modal, toast, empty } from './core/ui.js';
import { services, appIcon, tile, tileGrid, home, directory, activity, sectionTiles, parentRoute } from './core/navigation.js';
import { cosmic, authView } from './core/public.js';
import { api } from './core/api.js';
import { recordEditor } from './core/records.js';
import life from './products/life/index.js';
import learn from './products/learn/index.js';
import finance from './products/finance/index.js';
import health from './products/health/index.js';
import cloud from './products/cloud/index.js';
import connect from './products/connect/index.js';
import meet from './products/meet/index.js';
import store from './products/store/index.js';
import developer from './products/developer/index.js';
import pay from './products/pay/index.js';
import ai from './products/ai/index.js';
import account from './products/account/index.js';
import admin from './products/admin/index.js';
const products = [life, learn, finance, health, cloud, connect, meet, store, developer, pay, ai, account, admin].map(p=>webProduct(p,serviceOverview));
let session = { user: null }, schemas = {}, records = [], files = [], overview = null, productId = 'life', sectionId = 'hub', cleanups = [], installEvent = null, refreshId = 0;
const app = $('#app');
let priorRoute=location.hash;
window.addEventListener('hashchange',()=>{if(priorRoute!==location.hash){priorRoute=location.hash;window.scrollTo(0,0);}});
function backTo(parent){if(history.state?.novaFrom===parent){history.back();}else{history.replaceState({},'',parent);render();window.scrollTo(0,0);}}
function cleanup() { for (const f of cleanups.splice(0)) {
    try {
        f();
    }
    catch { }
} }
function brand() { return el('a', { class: 'brand', href: session.user ? '#life/hub' : '#home', 'aria-label': 'VEYLQON home' }, el('img', { src: '/assets/nova-orbit.svg', alt: '' }), el('span', {}, 'VEYL', el('span', { class: 'x' }, 'QON'))); }
function install() { if (installEvent) {
    const e = installEvent;
    installEvent = null;
    return e.prompt();
} modal('Install VEYLQON', box(muted('Open the browser menu and choose Install app or Add to Home Screen. On iOS Safari, use Share → Add to Home Screen. Installation varies by browser.'))); }
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
if ('serviceWorker' in navigator)
    navigator.serviceWorker.register('/sw.js').catch(() => { });
const ctx = { api, get user() { return session.user; }, get schemas() { return schemas; }, get records() { return records; }, get files() { return files; }, get overview() { return overview; }, openService(kind) { const id=serviceForRecord(kind); if(!id)return false; ctx.go(id);return true; }, syncFiles(next,owner) { if(session.user?.id===owner&&Array.isArray(next)) files=next; }, get(kind) { return records.filter(r => r.kind === kind && !r.deleted); }, cleanup(f) { cleanups.push(f); }, go(p, s = 'hub') { [p,s]=webRoute(p,s); const next = p + '/' + s; if (location.hash.slice(1) === next)
        render();
    else {const from=location.hash||'#life/hub';history.pushState({novaFrom:from},'', '#'+next);render();window.scrollTo(0,0);} }, async create(kind, data) { const r = await api('/api/records', 'POST', { kind, data }); records.unshift(r); return r; }, async update(r, data) { await api('/api/records/' + r.id, 'PATCH', { revision: r.revision, data }); Object.assign(r, data, { revision: r.revision + 1, updated: new Date().toISOString() }); return r; }, async trash(r) { await api('/api/records/' + r.id, 'PATCH', { revision: r.revision, deleted: true }); r.deleted = true; r.revision++; }, async reloadSession() { session = await api('/api/session'); }, async refresh() { const id = ++refreshId; const [r, f, o] = await Promise.all([api('/api/records'), api('/api/files'), api('/api/ecosystem/overview').catch(()=>null)]); if (id !== refreshId || !session.user)
        return; records = r; files = f; overview=o; render(); }, async signout() { await api('/api/logout', 'POST', {});clearAlertState();setAirAccount('');activityRecorder.account(''); session = { user: null, registration: session.registration, emailDelivery:session.emailDelivery }; records = []; files = []; overview=null; refreshId++; cleanup(); location.hash = 'login'; renderAuth(false); } };
function renderLanding(){cleanup();delete document.body.dataset.product;document.body.classList.remove('mineral');document.body.classList.add('light');document.title='VEYLQON | Your digital ecosystem';const listings=el('div',{class:'grid','aria-live':'polite'}),heroDownloads=el('div');app.replaceChildren(el('main',{class:'landing immersive'},el('header',{class:'auth-head landing-header'},brand(),row(btn('Sign in',()=>location.hash='login','primary'))),el('section',{class:'landing-hero'},cosmic(),el('div',{class:'eyebrow'},'THE CONNECTED DIGITAL ECOSYSTEM'),el('h1',{},'One account. ',el('span',{class:'brand-highlight'},'All possibilities.')),el('p',{class:'lead'},'Plan your life and view progress across your VEYLQON applications. Specialized tools will live in their own mobile apps.'),row(btn('Explore VEYLQON',()=>location.hash=session.registration!==false?'register':'login','primary'),btn('Sign in',()=>location.hash='login')),heroDownloads),el('section',{class:'landing-products'},el('div',{class:'section-intro'},el('div',{class:'eyebrow'},'A WORLD OF POSSIBILITIES'),h2('Your whole ecosystem, one identity.')),listings),el('footer',{class:'auth-footer'},el('span',{},'VEYLQON · Your digital ecosystem'),el('nav',{'aria-label':'Legal information',class:'legal-links'},el('a',{href:'/privacy.html'},'Privacy Policy'),el('a',{href:'/terms.html'},'Terms of Service')))));
 cleanups.push(watchMarketplaceCatalog(state=>{
  const apps=marketplaceListings(state);
  heroDownloads.replaceChildren(apps.some(a=>a.id==='life'&&a.availability==='released')?lifeDownloadPanel(install):box(btn('Install PWA',install),muted('On iPhone or browser: install the Life OS PWA.')));
  listings.replaceChildren(...(apps.length?apps.map(({id,name,description,availability})=>el('section',{class:'card landing-tile'},appIcon(id),h2(name),muted(description),availability==='released'?productDownloadActions(id,install):el('span',{class:'badge'},'Coming soon'))):[empty('No published app listings available right now.')]));
 }));
}
function publicRoute(){const [mode,token]=location.hash.slice(1).split('/');if(mode==='login'||mode==='forgot'||mode==='reset-password'||mode==='verify-email'||mode==='register'&&session.registration!==false)return renderAuth(mode==='register',mode,token);renderLanding();}
function renderAuth(register=false,mode=register?'register':'login',token){cleanup();delete document.body.dataset.product;document.body.classList.remove('mineral');document.body.classList.add('light');authView({app,brand,install,session,api,boot,mode,token});app.append(el('nav',{class:'legal-links','aria-label':'Legal information'},el('a',{href:'/privacy.html'},'Privacy Policy'),el('a',{href:'/terms.html'},'Terms of Service')));}
function globalSearch() { const q = input('Search your records', 'search'), stage = box(); function paint() { const term = q.input.value.trim().toLowerCase(); const matched = term ? records.filter(r => !r.deleted && r.kind!=='lo.notes' && r.title?.toLowerCase().includes(term)).slice(0, 40) : []; stage.replaceChildren(...matched.map(r => row(btn(r.title, () => { d.close(); recordEditor(ctx, r.kind, r); }, 'small'), muted(schemas[r.kind]?.label || r.kind))), ...(!matched.length ? [empty('Enter a title to find your records')] : [])); } const d = modal('Global search', box(q.node, stage)); q.input.oninput = paint; paint(); q.input.focus(); }
let previousPrimaryIndex=null;
function render(){cleanup();const signedIn=session.user&&(!session.user.emailRequired||session.user.emailVerified);setAirAccount(signedIn?session.user.id:'');activityRecorder.account(signedIn?session.user.id:'');if(!session.user)return publicRoute();let [pid,sid]=location.hash.slice(1).split('/');const mapped=webRoute(pid,sid);if(mapped[0]!==pid||mapped[1]!==sid){[pid,sid]=mapped;history.replaceState({},'','#'+pid+'/'+sid);}if(['verify-email','reset-password','forgot'].includes(pid))return publicRoute();if(session.user.emailRequired&&!session.user.emailVerified){document.body.classList.remove('mineral');document.body.classList.add('light');app.replaceChildren(el('main',{class:'auth verify-gate'},brand(),card(h2('Verify your email'),muted('Enter the six-digit code sent to '+session.user.email+'. Codes expire after five minutes.'),(()=>{const field=otpFusion('Six-digit email verification code');return el('div',{class:'stack'},field.node,btn('Verify code',async()=>{if(!/^[0-9]{6}$/.test(field.input.value))throw Error('Enter the six-digit code.');field.begin();try{const result=await api('/api/auth/verify-code','POST',{code:field.input.value});await field.verified(result);await boot();}catch(e){field.fail();toast(e.message);}},'primary'));})(),btn('Resend verification code',async()=>{try{await api('/api/auth/send-verification-code','POST',{});toast('Verification code sent');}catch(e){toast(e.message);}},'small'),btn('Sign out',()=>ctx.signout()))));return;}
const pref=ctx.get('na.preferences')[0]||{};
const light=!(pref.theme==='Dark'||pref.theme==='System'&&!matchMedia('(prefers-color-scheme: light)').matches);
document.body.classList.add('mineral');document.body.classList.toggle('light',light);document.body.classList.toggle('reduced',!!pref.reducedMotion);
document.documentElement.style.removeProperty('--accent');
const allowed=products.filter(p=>p.id!=='admin'||session.admin);
let p=allowed.find(x=>x.id===pid)||life;let s=p.sections.find(x=>x[0]===sid&&(p.id!=='pay'||sid!=='wallet'))||p.sections[0];
const active=hubSection(pid,sid),mainRoute=(!pid||pid==='home'||pid==='life'&&s[0]==='hub'||!allowed.some(x=>x.id===pid)&&!['catalog','air'].includes(pid));
const title=pid==='catalog'||pid==='home'&&sid==='services'?'Services':pid==='air'?'AIR':pid==='home'&&sid==='activity'?'Activity':mainRoute?'Life OS':pid==='account'?'Profile':s[0]==='hub'?p.name:s[1];
const avatar=el('button',{class:'avatar',type:'button','aria-label':'My account',onClick:()=>ctx.go('account')},session.user.avatar?el('img',{src:session.user.avatar,alt:''}):session.user.name.slice(0,1).toUpperCase());
const workspace=el('div',{class:'mineral-workspace',id:'workspace'});
const rail=el('aside',{class:'mineral-rail'},brand(),muted('THE VEYLQON ECOSYSTEM'),mineralNav(ctx,active),el('div',{class:'mineral-rail-footer'},muted('One account. Every possibility.'),el('div',{class:'mineral-rail-status'},'VEYLQON')));
const header=el('header',{class:'mineral-header'},el('div',{class:'mineral-header-title'},el('span',{class:'mineral-mobile-brand'},brand()),el('span',{class:'mineral-header-context'},title)),row(btn('Search',globalSearch,'small'),el('button',{type:'button',class:'btn small mineral-quick-action','aria-label':'Reminders and alarms',title:'Reminders and alarms',onClick:()=>ctx.go('life','reminders')},'♧'),el('button',{type:'button',class:'btn small mineral-quick-action','aria-label':'Open VEYLQON AIR',title:'Open VEYLQON AIR',onClick:()=>openAir(ctx)},'◉'),avatar));
document.body.dataset.product='mineral';
app.replaceChildren(el('div',{class:'mineral-shell'},rail,el('main',{class:'mineral-main'},header,activeActivityBar(ctx),workspace)));
document.title=title+' | VEYLQON';
try{
 if(pid==='catalog')workspace.append(catalogDetail(ctx,sid));
 else if(pid==='air')workspace.append(airLanding(ctx));
 else if(pid==='home'&&sid==='services')workspace.append(serviceCatalog(ctx));
 else if(pid==='home'&&sid==='activity')workspace.append(activity(ctx));
 else if(mainRoute){
  workspace.append(home(ctx));
  if(!session.user.username||!session.user.dob||!session.user.phone)workspace.prepend(card(muted('Complete your account details to personalize VEYLQON.'),btn('Complete profile',()=>ctx.go('account'),'primary')));
 }else{
  if(p.id==='life'&&s[0]!=='hub')workspace.append(el('div',{class:'mineral-local-nav'},btn('← Life OS',()=>ctx.go('life'),'small')));
  if(p.id==='account')workspace.append(el('section',{class:'mineral-local-nav'},sectionTiles(p,ctx)));
  if(!['life','account','admin'].includes(p.id))workspace.append(el('div',{class:'mineral-local-nav'},btn('← App details',()=>ctx.go('catalog',p.id),'small'),s[0]!=='hub'?btn('Progress overview',()=>ctx.go(p.id),'small'):null));
  workspace.append(s[2](ctx));
  if(pid==='account'&&s[0]==='hub')workspace.append(assistantSettings(ctx));
 }
 if(session.admin&&mainRoute)workspace.append(btn('Admin workspace',()=>ctx.go('admin'),'small'));
 workspace.append(el('footer',{class:'mineral-footer'},mainRoute&&sid!=='services'&&sid!=='activity'?lifeDownloadActions(install):null,btn('Recent activity',()=>ctx.go('home','activity'),'small'),btn('Refresh',()=>ctx.refresh(),'small'),muted('VEYLQON · Your connected ecosystem')));
}catch(e){workspace.append(notice('Workspace error: '+e.message));console.error(e);}}

async function boot() { try {
    session = await api('/api/session');
    if (!session.user) {
        setAirAccount('');activityRecorder.account('');publicRoute();
        return;
    }
    if(session.user.emailRequired&&!session.user.emailVerified){render();return;}
    const s = await api('/api/schemas');
    schemas = s;
    await ctx.refresh();
}
catch (e) {
    app.replaceChildren(el('div', { class: 'boot' }, brand(), notice(e.message), btn('Retry', boot, 'primary')));
} }
document.addEventListener('visibilitychange',()=>{if(document.hidden&&activityRecorder.snapshot().running)activityRecorder.pause('Paused · web tab is not visible');});
window.addEventListener('pagehide',()=>{if(activityRecorder.snapshot().running)activityRecorder.pause('Paused · web page closed');});
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',()=>{if(session.user&&ctx.get('na.preferences')[0]?.theme==='System')render();});
window.addEventListener('hashchange', () => { if (session.user)
    render();
else
    publicRoute(); });
let polling=false;async function alertsTick(){if(!session.user||session.user.emailRequired&&!session.user.emailVerified||polling)return;polling=true;try{await pollAlerts(ctx);}catch{}finally{polling=false;}}
setInterval(alertsTick,5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void alertsTick();});
boot();
