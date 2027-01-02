import {el,box,row,card,btn,h2,muted,page,empty} from './ui.js';
import {appServices} from './ecosystem-model.js';
import {marketplaceCatalog,watchMarketplaceCatalog,androidButton} from './app-downloads.js';
import {marketplaceListings,activeMarketplaceDevelopment,deferredMarketplaceProducts} from './marketplace.js';
import {openAir} from './air.js';
import {openAirDayPlan} from './air-day-plan.js';
import {notificationControls} from './notifications.js';

export const hubNavigation=[
 ['▤','Livtide','life','hub'],['▥','Analytics','life','analytics'],
 ['▦','Services','home','services'],['◉','AIR','air','hub'],['◎','Profile','account','hub']
];
const categories={
 life:'Productivity',health:'Health & fitness',learn:'Education',finance:'Finance',pay:'Finance',
 cloud:'Productivity',connect:'Communication',meet:'Communication',
 store:'Shopping',developer:'Productivity',ai:'Productivity'
};
const icons={life:'▤',health:'♥',learn:'▤',finance:'▥',pay:'↔',cloud:'☁',connect:'☏',meet:'◫',store:'▣',developer:'‹›',ai:'✧'};
export const catalogApps=appServices.map(([id,name,description])=>({id,name,description,category:categories[id],symbol:icons[id]}));
export const catalogCategories=['All','Health & fitness','Education','Finance','Productivity','Communication','Shopping','My shortcuts'];
export function hubSection(pid,sid){
 if(pid==='life'&&sid==='analytics')return 'Analytics';
 if(pid==='catalog'||pid==='home'&&sid==='services'||pid==='money'||catalogApps.some(x=>x.id===pid))return 'Services';
 if(pid==='air')return 'AIR';if(pid==='account')return 'Profile';return 'Livtide';
}
function listedApps(state,active){
 return marketplaceListings(state,active).map(a=>({...a,category:categories[a.id],symbol:icons[a.id]}));
}
export function filterCatalog(query='',category='All',pinned,state=marketplaceCatalog(),active=activeMarketplaceDevelopment){
 const q=query.trim().toLowerCase();
 const apps=listedApps(state,active),ids=new Set(Array.isArray(pinned)?pinned:apps.map(a=>a.id));
 if(ids.has('money')){ids.add('finance');ids.add('pay');}if(ids.has('connect'))ids.add('meet');
 return apps.filter(a=>(category==='All'||category==='My shortcuts'&&ids.has(a.id)||a.category===category)&&(!q||[a.name,a.description,a.category].some(s=>s.toLowerCase().includes(q))));
}
export function mineralNav(c,active){
 return el('nav',{class:'mineral-nav','aria-label':'Main navigation'},...hubNavigation.map(([icon,name,pid,sid])=>el('button',{
 type:'button',class:name===active?'active':'', 'aria-current':name===active?'page':undefined,onClick:()=>c.go(pid,sid)
 },el('span',{'aria-hidden':'true'},icon),el('span',{},name))));
}
function icon(a,large=false){return el('span',{class:'mineral-app-icon'+(large?' large':'')+(['health','life','learn','store','ai'].includes(a.id)?' brand-app-icon':''),'aria-hidden':'true'},el('img',{src:a.id==='ai'?'/assets/products/air-app.png':['health','life','learn','store'].includes(a.id)?'/assets/products/'+a.id+'-app.png':'/assets/products/'+a.id+'.svg',alt:''}));}
function releaseLabel(state,id){
 const r=deferredMarketplaceProducts.includes(id)?null:state.releases[id];
 return r?(state.stale?'Last known release · ':'Android · ')+r.version:activeMarketplaceDevelopment.includes(id)?'Coming soon':'Not listed in the marketplace';
}
function appTile(c,a,state,featured=false){
 return el('article',{class:'mineral-app-card'+(featured?' featured':'')},
 icon(a,featured),el('div',{class:'mineral-app-copy'},el('small',{class:'mineral-category'},featured?'FEATURED · '+a.category:a.category),h2(a.name),el('p',{},a.description),el('small',{class:'mineral-release'},releaseLabel(state,a.id))),
 a.id==='learn'?el('a',{class:'btn primary',href:'https://mentorslate.veylqon.pages.dev/'},'Open MentorSlate web'):a.availability==='released'?btn('View app',()=>c.go('catalog',a.id),featured?'primary':'small'):el('span',{class:'badge'},'Coming soon'));
}
export function serviceCatalog(c){
 let selected='All',state=marketplaceCatalog();const query=el('input',{type:'search',placeholder:'Search apps, services and categories','aria-label':'Search services'});
 const filters=el('div',{class:'mineral-filters','aria-label':'Service categories'}),stage=el('div',{class:'mineral-catalog-results','aria-live':'polite'});
 const status=el('small',{class:'mineral-catalog-status',role:'status'},'Checking published Android releases…');
 function paint(){
  const availableCategories=new Set(listedApps(state,activeMarketplaceDevelopment).map(a=>a.category));
  const names=catalogCategories.filter(name=>name==='All'||name==='My shortcuts'||availableCategories.has(name));
  if(!names.includes(selected))selected='All';
  filters.replaceChildren(...names.map(name=>el('button',{type:'button',class:'mineral-filter'+(selected===name?' active':''),'aria-pressed':String(selected===name),onClick:()=>{selected=name;paint();filters.querySelector('[aria-pressed="true"]')?.focus();}},name)));
  const apps=filterCatalog(query.value,selected,c.user.homeServices,state);
  const featured=selected==='All'&&!query.value.trim()?apps.find(a=>a.id==='health'):null;
  const list=featured?apps.filter(a=>a!==featured):apps;
  stage.replaceChildren(...(featured?[appTile(c,featured,state,true)]:[]),el('div',{class:'mineral-catalog-heading'},h2(selected==='All'?'Explore all apps':selected),muted(apps.length+' services')),list.length?el('div',{class:'mineral-catalog-grid'},...list.map(a=>appTile(c,a,state))):empty('No other services match your search.'));
 }
 query.addEventListener('input',paint);
 const stop=watchMarketplaceCatalog(s=>{state=s;status.textContent=s.stale?'Showing last known published apps; live catalog unavailable.':'Published app releases verified.';paint();});
 c.cleanup?.(stop);
 return el('section',{class:'mineral-market'},el('div',{class:'mineral-page-heading'},el('div',{class:'eyebrow'},'YOUR DIGITAL ECOSYSTEM'),el('h1',{},'Services'),el('p',{},'Discover purpose-built apps. One VEYLQON identity, every service connected.')),
 el('div',{class:'mineral-catalog-search'},query),filters,status,stage);
}
export function catalogDetail(c,id){
 const a=id==='life'?{id,name:'Livtide',description:'Your day, in sync',category:categories.life,symbol:icons.life}:catalogApps.find(a=>a.id===id);
 if(!a)return page('Service not found','Choose an app from the catalog.',btn('Browse services',()=>c.go('home','services'),'primary'));
 const release=box(muted('Checking Android availability…'));const note=el('p',{},'');
 const stop=watchMarketplaceCatalog(state=>{
  const r=deferredMarketplaceProducts.includes(id)?null:state.releases[id];release.replaceChildren(muted(releaseLabel(state,id)),...(r?[el('a',{class:'btn primary apk-download',href:r.url},'Download Android APK · '+r.version)]:[]));
  note.textContent=r?(state.stale?'Last known published release. ':'Published release. ')+(r.url.includes('/VEYLQON-')?'Signed Android APK. Earlier versions may show the former app name until updated.':'Legacy release filename; the new branded APK will appear when published.'):'No published Android release is listed here. Existing web workspace data remains available.';
 });
 c.cleanup?.(stop);
 const detail=c.overview?.services?.[id];
 return el('section',{class:'mineral-market'},btn('← All services',()=>c.go('home','services'),'small'),
 el('article',{class:'mineral-detail-hero'},icon(a,true),el('div',{class:'mineral-app-copy'},el('div',{class:'eyebrow'},a.category),el('h1',{},a.name),muted('by VEYLQON'),el('p',{},a.description),row(id==='learn'?el('a',{class:'btn primary',href:'https://mentorslate.veylqon.pages.dev/'},'Open MentorSlate web'):btn('Open web workspace',()=>c.go(id),'primary'),id==='health'?btn('Open GPS recorder',()=>c.go('health','gps')):null),release)),
 el('div',{class:'mineral-detail-grid'},card(h2('About this app'),el('p',{},a.description+'. Use your existing VEYLQON account.'),muted(id==='health'?'The web workspace includes GPS activity recording. For screen-off tracking, use the Android app.':id==='ai'?'The web workspace includes Life OS drafts; global AIR remains a separate assistant.':'The web workspace is an overview of your saved data. Specialized actions belong to the standalone app.')),card(h2('Platforms & availability'),muted('Web workspace · Android APK when listed'),note),card(h2('Your account'),muted(detail?.connected?'Connected to your account':detail?.hasData?'Saved account data exists; mobile connection is not established.':'No confirmed mobile connection.'),btn('View account workspace',()=>c.go(id)))));
}
export function airLanding(c){
 return page('AIR','Your global VEYLQON assistant and health coach.',
 el('section',{class:'mineral-air-hero'},el('div',{class:'mineral-air-orb','aria-hidden':'true'},'◉'),box(el('div',{class:'eyebrow'},'VEYLQON INTELLIGENCE'),el('h2',{},'How can AIR help today?'),muted('Talk or type naturally, in supported English, Kannada, Hindi or mixed speech. Actions use service-specific permissions.'),row(btn('Open AIR',()=>openAir(c),'primary'),btn('Plan my day',()=>openAirDayPlan(c))),androidButton('ai'))),
 el('div',{class:'mineral-detail-grid'},card(h2('Livtide'),muted('Draft tasks and reminders or create a reviewed daily plan.'),btn('Plan with AIR',()=>openAirDayPlan(c))),card(h2('Health agent & coach'),muted('Record a run, pause or resume it, or ask a coaching question in AIR.'),btn('Open AIR controls',()=>openAir(c)),btn('Explore Fitvyn',()=>c.go('catalog','health'))),card(h2('Your privacy'),muted('The web version listens only after you tap the microphone. Provider sharing and Health action permissions are separate. Background wake and phone calls are not enabled in the browser.'),btn('Review settings',()=>c.go('account')))));
}
export function assistantSettings(c){return box(card(h2('AIR permissions'),muted('AIR’s web microphone is off until tapped. Health action permission, AI provider consent and training-data sharing are configured separately in the AIR session. Background wake requires a supported native app and its own permission.'),btn('Open AIR permissions',()=>openAir(c),'primary')),notificationControls(c))}
