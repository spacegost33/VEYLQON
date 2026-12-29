/* Fitvyn admin: data and action wiring for the 18 authentic Stitch screens.
 * No demo content or client authority. All operational reads and writes are
 * authenticated on the server and operate only on the Fitvyn scope. */
(function(){
  'use strict';
  const f=window.FV, screen=Number(f?.screen);
  if(!f||screen<201||screen>218)return;
  const $=(s,c=document)=>c.querySelector(s), $$=(s,c=document)=>Array.from(c.querySelectorAll(s));
  const A='/api/health/admin/', params=f.params||{};
  const value=(e,v)=>{if(e)e.value=v??'';}, text=(e,v)=>{if(e)e.textContent=v??'—';};
  const words=e=>(e?.textContent||'').replace(/\s+/g,' ').trim();
  const find=(label, scope=document, sel='button,a')=> $$(sel,scope).find(e=>words(e)===label||e.getAttribute('aria-label')===label);
  const labels=(label, scope=document)=>$$('label',scope).find(e=>words(e.querySelector('span')||e)===label);
  const field=(label, scope=document)=>labels(label,scope)?.querySelector('input,select,textarea');
  const bound=new WeakSet();
  let busy=false, access=null, expiryTimer=null, currentRole=null;
  const count=n=>Number.isFinite(Number(n))&&n!==null&&n!==undefined?Number(n).toLocaleString('en-IN'):'—';
  const rupees=n=>Number.isFinite(Number(n))&&n!==null&&n!==undefined?'₹'+(Number(n)/100).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2}):'—';
  const dt=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'—';
  const today=()=>new Date().toISOString().slice(0,10);
  const isoDate=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toISOString().slice(0,10):'';
  const arr=x=>Array.isArray(x)?x:[];
  const go=(n,p)=>f.go(n,p||{});
  const toast=x=>f.toast(String(x||'Operation unavailable'));
  const message=e=>e?.message||'Unable to complete the request.';
  const api=(p,m='GET',b)=>f.api(A+p,m,b);
  const reveal=()=>{if(typeof f.ready==='function')f.ready();else document.body.style.visibility='visible';};
  const login=()=>{document.body.style.visibility='hidden';go(201,{reauth:true});};
  const fail=e=>toast(message(e));
  const notifyErr=e=>{if(Number(e?.status)===401)login();else fail(e);};
  const safeCall=async(fn)=>{try{return await fn();}catch(e){notifyErr(e);return null;}};
  function action(e,fn){if(!e)return;bound.add(e);e.setAttribute('data-fv-bound','true');e.removeAttribute('data-toast');e.addEventListener('click',async ev=>{
    ev.preventDefault();ev.stopImmediatePropagation();
    if(busy||e.getAttribute('aria-disabled')==='true')return;
    busy=true; const was=e.disabled;e.disabled=true;
    try{await fn(ev,e);}catch(err){notifyErr(err);}finally{busy=false;e.disabled=!!was||e.getAttribute('aria-disabled')==='true';}
  },true);}
  function formSubmit(e,fn){if(!e)return;e.setAttribute('data-fv-bound','true');e.addEventListener('submit',async ev=>{ev.preventDefault();if(busy)return;busy=true;try{await fn();}catch(err){notifyErr(err);}finally{busy=false;}},true);}
  function disable(e,reason){if(!e)return;bound.add(e);e.setAttribute('data-fv-bound','true');e.removeAttribute('data-toast');e.title=reason;e.setAttribute('aria-disabled','true');if(e.tagName==='BUTTON'||e.tagName==='INPUT'||e.tagName==='SELECT'||e.tagName==='TEXTAREA'){e.disabled=true;}else{e.addEventListener('click',ev=>{ev.preventDefault();ev.stopImmediatePropagation();toast(reason);},true);}}
  function replaceLeaf(old,v,scope=document){for(const e of $$('*',scope))if(e.childElementCount===0&&words(e)===old)text(e,v);}
  function rowTemplate(table){const b=table?.querySelector('tbody');const t=b?.querySelector('tr')?.cloneNode(true); if(b)b.replaceChildren(); return {b,t};}
  function fillRows(data,template){const {b,t}=template;if(!b)return;b.replaceChildren();if(!data.length){const row=document.createElement('tr');const td=document.createElement('td');td.colSpan=b.closest('table')?.querySelectorAll('thead th').length||1;td.className='py-3.5 px-4 text-light-on-surface-variant font-body text-body-sm';td.textContent='No records available.';row.append(td);b.append(row);return;}for(const d of data){const row=t?t.cloneNode(true):document.createElement('tr'); const cells=$$('td',row);for(let i=0;i<d.length;i++){let c=cells[i];if(!c){c=document.createElement('td');row.append(c);}if(typeof d[i]==='function')d[i](c);else if(c.childElementCount===1&&c.firstElementChild.tagName==='SPAN')text(c.firstElementChild,d[i]); else text(c,d[i]);}b.append(row);}}
  function buttons(scope=document){return $$('button',scope);}
  function setOptions(select,values){if(!select)return;select.replaceChildren(...values.map(([v,label])=>{const o=document.createElement('option');o.value=v;o.textContent=label;return o;}));}
  function visible(e,on){if(e)e.hidden=!on;}
  function clearInputFields(){for(const e of $$('input,textarea')){if(e.type==='checkbox'||e.type==='radio')e.checked=false;else if(e.type!=='hidden'){e.value='';e.removeAttribute('value');}}}
  function newField(label,type='text',initial='',opts={}){
    const wrap=document.createElement('label');wrap.className='flex flex-col gap-1.5';
    const lab=document.createElement('span');lab.className='font-label text-label-md text-light-on-surface';lab.textContent=label;
    const input=document.createElement(opts.options?'select':'input');
    input.className='h-12 px-4 rounded-xl bg-light-surface-container-low border border-light-outline-variant font-body text-body-md text-light-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary';
    if(opts.options)setOptions(input,opts.options);else input.type=type;
    if(opts.autocomplete)input.autocomplete=opts.autocomplete;
    if(type==='password')input.autocomplete='current-password';
    if(opts.placeholder)input.placeholder=opts.placeholder;
    if(opts.maxLength)input.maxLength=opts.maxLength;
    if(opts.required)input.required=true;
    if(type==='number')input.step='any';
    if(opts.inputmode)input.inputMode=opts.inputmode;
    input.value=initial;
    wrap.append(lab,input);
    return {wrap,input};
  }
  function addButton(parent,label,fn,secondary=false){const b=document.createElement('button');b.type='button';b.className=secondary?'liquid-btn-soft px-4 h-10 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-md text-light-on-surface':'liquid-btn-primary px-4 h-10 rounded-full bg-forest-charcoal text-off-white font-label text-label-md';b.textContent=label;parent.append(b);action(b,fn);return b;}
  // Secure local form dialog uses the exact Stitch form/button tokens. Never store the secret.
  function ask(title,fields,confirmLabel='Confirm',note=''){return new Promise(resolve=>{
    const modal=document.createElement('dialog');modal.setAttribute('data-fv-bound','true'); modal.className='liquid-card p-6 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4 text-light-on-surface';
    modal.style.cssText='width:min(92vw,520px);max-height:85vh;overflow:auto;margin:auto;z-index:9999;';
    const fm=document.createElement('form');fm.className='flex flex-col gap-4'; const h=document.createElement('h2');h.className='font-title text-title-md text-light-on-surface';h.textContent=title;fm.append(h);
    if(note){const p=document.createElement('p');p.className='font-body text-body-sm text-light-on-surface-variant';p.textContent=note;fm.append(p);}
    const entries=fields.map(spec=>{const e=newField(spec.label,spec.type||'text',spec.initial||'',spec);fm.append(e.wrap);return [spec.key,e.input];});
    const foot=document.createElement('div');foot.className='flex gap-2 justify-end';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.className='liquid-btn-soft px-4 h-10 rounded-full bg-light-surface-container-low border border-light-outline-variant';
    const save=document.createElement('button');save.type='submit';save.textContent=confirmLabel;save.className='liquid-btn-primary px-4 h-10 rounded-full bg-forest-charcoal text-off-white font-label text-label-md';
    foot.append(cancel,save);fm.append(foot);modal.append(fm);document.body.append(modal);
    let done=false;const finish=r=>{if(done)return;done=true;for(const [,e] of entries)if(e.type==='password')e.value='';modal.close?.();modal.remove();resolve(r);};
    cancel.onclick=()=>finish(null);modal.addEventListener('cancel',ev=>{ev.preventDefault();finish(null);});fm.onsubmit=ev=>{ev.preventDefault();finish(Object.fromEntries(entries.map(([k,e])=>[k,e.value])));};
    if(typeof modal.showModal==='function')modal.showModal();else modal.setAttribute('open','');
  });}
  const creds=()=>ask('Verify with authenticator',[{key:'password',label:'Account password',type:'password',required:true},{key:'code',label:'Fresh 6-digit authenticator code',required:true,maxLength:6,inputmode:'numeric'}],'Verify');
  function csv(name,head,rows){const q=v=>'"'+String(v??'').replace(/^([=+\-@\t\r])/,"'$1").replace(/"/g,'""')+'"';const s=[head,...rows].map(r=>r.map(q).join(',')).join('\r\n');const b=new Blob([s],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  const routes=[
   ['admin-login-mfa',201],['admin-service-selector',202],['admin-overview',203],['admin-membership-revenue',204],['admin-plan-management',205],['admin-plan-editor',206],['admin-coupons-list',207],['admin-coupon-editor',208],['admin-coupon-report',209],['admin-training-catalogue',210],['admin-training-editor',211],['admin-challenge-management',212],['admin-challenge-editor',213],['admin-content-moderation',214],['admin-service-health',215],['admin-audit-history',216],['admin-roles-permissions',217],['admin-invite-admin',218]
  ];
  function routeFor(a){const path=a.getAttribute('data-fv-href')||a.getAttribute('href')||'';return routes.find(([s])=>path.includes('/'+s+'/'))?.[1];}
  async function lock(){try{await api('lock','POST',{});}finally{login();}}
  function nav(){for(const a of $$('a')){if(bound.has(a))continue;const n=routeFor(a);if(!n){disable(a,'Link unavailable');continue;}if(n===201){action(a,lock);continue;}action(a,()=>go(n));}}
  function leftovers(){for(const e of $$('button,a'))if(!bound.has(e)&&!e.disabled){disable(e,'Not supported by the connected Fitvyn service');}
   for(const e of $$('form'))e.addEventListener('submit',ev=>ev.preventDefault());}
  function bareMetric(label,metric,detail,scope=document){const e=$$('span,p',scope).find(x=>x.childElementCount===0&&words(x)===label);if(e){text(e.nextElementSibling,metric??'—');if(detail!==undefined)text(e.nextElementSibling?.nextElementSibling,detail);}}
  function scrubShell(){
    clearInputFields();
    replaceLeaf('A. Verma','Verified operator');replaceLeaf('Service Admin · MFA','Fitvyn · MFA');
    replaceLeaf('Hardware MFA Enforced','Authenticator MFA Required');
    replaceLeaf('Retention: 7 Years','Append-only audit');
    replaceLeaf('Fitvyn Telemetry · ap-south-1','Fitvyn diagnostics');
    replaceLeaf('TLS 1.3 · MFA Required','Secure session · MFA required');
    replaceLeaf('Session auto-locks after 15 min idle','MFA session expires after 15 minutes');
    replaceLeaf('SSO + TOTP','Account + TOTP');
    replaceLeaf('Versioned Draft: v4.0','Training Plan Editor');
  }
  async function authPage(){
    let signed=false, password='', pending=null, enrollmentToken='', accountName='';
    const panel=$('#panel-login'), mfa=$('#panel-mfa'), emailField=$('input[type=email]',panel), pw=$('#pw-input'), code=$('input[aria-label="6-digit MFA code"]',mfa);
    const submit=$('button[type=submit]',panel), verify=$('a',mfa), info=$('p span',mfa);
    emailField.autocomplete='username';pw.autocomplete='current-password';code.autocomplete='one-time-code';code.inputMode='numeric';
    emailField.required=true;pw.required=true;code.placeholder='000000';
    replaceLeaf('Attempts remaining: 4 / 5','Rate limits enforced on server');
    for(const s of ['Simulate denied','Simulate invalid']){const b=find(s);if(b){b.hidden=true;disable(b,'Simulation is not available in the live console');}}
    const showStep=active=>{panel.classList.toggle('hidden',active);panel.classList.toggle('flex',!active);mfa.classList.toggle('hidden',!active);mfa.classList.toggle('flex',active);for(const [id,on] of [['#tab-login',!active],['#tab-mfa',active]]){const b=$(id);b.classList.toggle('bg-forest-charcoal',on);b.classList.toggle('text-off-white',on);b.classList.toggle('text-light-on-surface',!on);b.setAttribute('aria-selected',String(on));}};
    action($('#tab-login'),()=>{showStep(false);pw.value='';password='';enrollmentToken='';pending=null;signed=false;$('#fv-enrollment-secret')?.remove();});
    action($('#tab-mfa'),()=>{if(!signed){toast('Authenticate credentials first.');return;}showStep(true);});
    action($('button[aria-label="Toggle password visibility"]',panel),()=>{pw.type=pw.type==='password'?'text':'password';text($('#pw-icon'),pw.type==='password'?'visibility':'visibility_off');});
    action(find('Account recovery'),async()=>{if(!emailField.value.trim()){toast('Enter your registered email address first.');return;}const answer=await ask('Account recovery',[],'Send recovery email','Request a recovery email for the account you entered. This does not bypass administrator MFA.');if(answer!==null){await f.api('/api/auth/forgot','POST',{email:emailField.value.trim()});toast('If this account exists, a recovery message will be sent.');}});
    const loginSubmit=async()=>{
      const identifier=emailField.value.trim();if(!identifier||pw.value.length<12)throw Error('Enter your registered email and account password (12 or more characters).');
      password=pw.value;pw.value='';
      let res;
      try{
        res=await f.api('/api/login','POST',{identifier,password,remember:false});
        const a=await api('access'); if(!a.admin)throw Error('This verified account has no Fitvyn administrator grant.');
        accountName=identifier; text(info,accountName);signed=true;pending=a.status==='pending'?a:null;
        if(pending){
          const details=await ask('Enroll your authenticator',[{key:'token',label:'Administrator enrollment token',required:true,autocomplete:'off'}],'Start enrollment','Use the one-time token issued by the initial SQL provisioning or an authorized inviter.');
          if(!details){signed=false;password='';return;}
          enrollmentToken=details.token;
          const setup=await api('enroll/start','POST',{password,enrollmentToken});
          if(!setup?.secret)throw Error('Authenticator setup failed.');
          // Add only the enrollment instructions to the existing MFA card. No storage.
          let p=$('#fv-enrollment-secret');if(!p){p=document.createElement('p');p.className='font-body text-body-sm text-light-on-surface';p.id='fv-enrollment-secret';mfa.insertBefore(p,mfa.querySelector('label'));}
          text(p,'Add a new TOTP key in your authenticator app: '+setup.secret+'. Then enter its six-digit code below. Never share this key.');
          password='';
        }
        showStep(true);code.focus();toast('Enter your authenticator code.');
      }catch(e){password='';signed=false;try{await f.api('/api/logout','POST',{});}catch{}throw e;}
    };
    formSubmit(panel,loginSubmit);action(submit,loginSubmit);
    const verifyAction=async()=>{
      if(!signed)throw Error('Sign in with credentials first.');
      if(!/^\d{6}$/.test(code.value.trim()))throw Error('Enter a six-digit code from your authenticator.');
      const c=code.value.trim();code.value='';
      try{
        if(pending)await api('enroll/finish','POST',{enrollmentToken,code:c});
        else {if(!password){const again=await ask('Re-enter your password',[{key:'password',label:'Account password',type:'password',required:true}],'Verify');if(!again)return;password=again.password;}await api('verify','POST',{password,code:c});}
        const a=await api('access'); if(!a.admin||!a.mfaVerified)throw Error('Administrator MFA not verified.');
        password='';enrollmentToken='';signed=false;$('#fv-enrollment-secret')?.remove();go(202);
      }finally{password='';}
    };
    action(verify,verifyAction);code.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();verify.click();}});
    showStep(false);reveal();
  }
  async function servicePage(){
    const main=$('main'),header=$('header'); const card=$('section > a',main); const cards=$$('section > article',main);
    const s=$$('span',header).find(e=>words(e).startsWith('MFA Verified'));text(s,'MFA verified');
    replaceLeaf('Last verified: 10:08 IST','Verified for this session',main);
    text(card?.querySelector('span[class*="tabular-nums"]'),'—');replaceLeaf('Healthy','Status unavailable',main);replaceLeaf('Service Admin',currentRole||'Authorized',main);replaceLeaf('Travel & Transit','Voice Assistant',main);replaceLeaf('Digital Publishing','Shopping & Marketplace',main);replaceLeaf('Home & Living','Life Planning',main);
    for(const c of cards){const role=$$('span',c).find(e=>words(e)==='Role Scope');if(role)text(role.nextElementSibling,'Not authorized');const health=$$('span',c).find(e=>words(e)==='Status unavailable');if(health)text(health,'Unavailable');for(const metric of $$('span.font-mono',c))text(metric,'—');for(const b of buttons(c)){text(b,'No Access');disable(b,'Only the server-authorized Fitvyn workspace is implemented.');}}
    const d=await api('services'), svc=arr(d?.services).find(x=>x.id==='fitvyn'&&x.available===true);
    if(svc){action(card,()=>go(203));const r=$$('span',card).find(e=>words(e)==='Role Scope');if(r)text(r.nextElementSibling,svc.role||currentRole||'Authorized');const health=$$('span',card).find(e=>words(e)==='Status unavailable');if(health)text(health,'Authorized');
      try{const a=await api('dashboard');text(card?.querySelector('span[class*="tabular-nums"]'),count(a.metrics?.activeMembers));}catch{}
    }else disable(card,'The server did not authorize Fitvyn.');
  }
  function overviewEmpty(){
    const cards=$$('main > section:first-of-type > a');for(const c of cards){const a=$$('span',c);text(a[1],'—');text(a[2],'Unavailable');}
    const groups=$$('main > section:nth-of-type(2) article .grid > div');for(const g of groups){if(g.firstElementChild)g.firstElementChild.style.height='0';}
    const article=$('main > section:nth-of-type(2) article');text($('div > span.font-mono',article),'—');text($('p',article),'No verified trend loaded');
    for(const label of ['Published Training Plans','Active Public Challenges','Moderation Queue','Starter Plan Price'])bareMetric(label,'—');
    replaceLeaf('Healthy','Status unavailable');
  }
  async function overviewPage(){
    overviewEmpty();
    let period=30;
    const render=async()=>{
      const d=await api('dashboard'),m=d.metrics||{};
      bareMetric('Active Memberships',count(m.activeMembers),'Current active memberships');
      bareMetric('Verified Gross Receipts',rupees(m.verifiedRevenuePaise),d.paymentsEnabled?'Verified receipts only':'Paid checkout not configured');
      bareMetric('Coupon Activations',count(m.totalActivations),'All recorded activations');
      bareMetric('Recording Success','—','Telemetry not collected');
      bareMetric('Starter Plan Price',d.plan?rupees(d.plan.pricePaise)+' / '+d.plan.periodDays+'d':'—');
      const reads=await Promise.allSettled([api('membership-analytics?days='+period),api('catalogue'),api('challenges'),api('moderation'),api('diagnostics')]);
      const [a,cat,ch,mod,diag]=reads.map(r=>r.status==='fulfilled'?r.value:null);
      if(cat)bareMetric('Published Training Plans',count(arr(cat.items).filter(x=>x.status==='published').length));
      if(ch)bareMetric('Active Public Challenges',count(arr(ch.items).filter(x=>x.status==='published'&&Date.parse(x.startsAt)<=Date.now()&&Date.parse(x.endsAt)>Date.now()).length));
      if(mod)bareMetric('Moderation Queue',count(arr(mod.items).filter(x=>!x.hidden).length));
      if(diag){replaceLeaf('Status unavailable',diag.status==='ready'?'Ready':'Unavailable');}
      if(a){
        const days=arr(a.days).slice(-7), chart=$('main > section:nth-of-type(2) article .grid');
        const columns=chart?Array.from(chart.children):[], vals=days.map(x=>Number(x.verifiedRevenuePaise));
        const ceiling=Math.max(1,...vals);
        columns.forEach((col,i)=>{const row=days[i];const bar=col.firstElementChild;visible(col,!!row);if(row){bar.style.height=(Math.max(0,Number(row.verifiedRevenuePaise)||0)/ceiling*100)+'%';text(col.querySelector('span'),String(row.day||'').slice(5));col.title=rupees(row.verifiedRevenuePaise);}});
        const article=$('main > section:nth-of-type(2) article');text($('p',article),days.length?'Last '+days.length+' reported day(s) · Verified receipts':'No verified revenue history');text($('div > span.font-mono',article),days.length?rupees(vals.reduce((x,y)=>x+y,0)/days.length)+' avg/day':'—');
      }
    };
    for(const [label,n] of [['Today',1],['7d',7],['30d',30],['90d',90]])action(find(label),async()=>{period=n;await render();toast('Revenue trend refreshed.');});
    action(find('Refresh overview'),render);
    const theme=$('#fitvyn-admin-theme-toggle');action(theme,(ev)=>{const dark=document.documentElement.classList.contains('dark');f.setTheme(dark?'light':'dark',ev);theme.setAttribute('aria-pressed',String(!dark));text(theme.querySelector('span'),dark?'dark_mode':'light_mode');const lbl=theme.lastElementChild;if(lbl&&lbl!==theme.firstElementChild)text(lbl,dark?'Dark':'Light');});
    await render();
  }
  async function revenuePage(){
    const template=rowTemplate($('table'));
    const fields=['Gross Receipts','Refunds','Gateway Fees','Net Settled','Unsettled'];fields.forEach(x=>bareMetric(x,'—'));
    let report=null, mode='summary', status='All';
    const heads=$$('thead th');
    const render=()=>{const rows=arr(report?.days);const summary=mode==='summary'||mode==='coupons';heads.forEach((h,i)=>text(h,summary?['Date','Activations','Verified Receipts','Discounts','Currency'][i]:['Redacted Ref','Plan Version','Amount (INR)','Status','Timestamp (IST)'][i]));
      fillRows(summary?rows.map(x=>[x.day,count(x.activations),rupees(x.verifiedRevenuePaise),rupees(x.discountPaise),'INR']):[],template);
      if(!summary)toast('Merchant payment and settlement records are not configured.');
    };
    const refresh=async()=>{report=await api('membership-analytics');const m=report.metrics||{};bareMetric('Gross Receipts',rupees(m.verifiedRevenuePaise));render();};
    for(const tab of ['Summary','Payments','Settlements','Coupons'])action(find(tab),()=>{mode=tab.toLowerCase();render();});
    $('select[aria-label="Filter status"]')?.addEventListener('change',e=>{status=e.target.value;if(status!=='All')toast('Filtering verified provider records is unavailable until a merchant is connected.');render();});
    action(find('Reconcile'),async()=>{await refresh();toast('Verified aggregate refreshed. Payment gateway is not configured.');});
    action(find('Export Aggregate'),()=>{if(!report)throw Error('Load report before exporting.');csv('fitvyn-membership-aggregate.csv',['Date','Activations','Verified Revenue (paise)','Discount (paise)'],arr(report.days).map(x=>[x.day,x.activations,x.verifiedRevenuePaise,x.discountPaise]));});
    await refresh();
  }
  async function plansPage(){
    const template=rowTemplate($('table'));const cards=$$('main article');
    for(const c of cards){for(const e of $$('h3,p',c))text(e,'—');for(const e of $$('span',c).filter(x=>!x.querySelector('*')))text(e,'—');}
    const plan=await api('plan');const p=plan.plan||plan;
    const live=cards[0], future=cards[1];
    text($('h3',live),'Fitvyn Pro');text($('p.tabular-nums',live),rupees(p.pricePaise)+' / '+p.periodDays+' days');
    const spans=$$('span',live);text(spans[0],p.enabled?'Live':'Disabled');text(spans[1],'INR · '+p.periodDays+' days');
    const desc=$$('p',live).at(-1);text(desc,'Existing membership expiry is unchanged. Paid checkout requires a configured provider.');
    text($('h3',future),'Pricing updates');text($('p',future),'Immediate plan changes only');const fs=$$('span',future);text(fs[0],'Not scheduled');text(fs[1],'Scheduling unavailable');
    const btn=$('a',future);text(btn,'Edit current plan');action(btn,()=>go(206));
    const create=find('add Create Version')||$$('a').find(a=>words(a).includes('Create Version'));if(create){text(create,'Edit price');action(create,()=>go(206));}
    replaceLeaf('Historical Immutable Versions','Historical Versions (not available)');
    fillRows([],template);
  }
  async function planEditor(){
    const p=(await api('plan')).plan;
    const price=field('Price (INR)'),duration=field('Duration (Days)'),name=field('Plan Name'),version=field('Version Tag'),date=field('Effective Start Date'),benefits=field('Included Benefits'),check=$('form input[type=checkbox]');
    value(name,'Fitvyn Pro');value(version,'Current plan');value(price,Number(p.pricePaise)/100);value(duration,p.periodDays);value(date,today());value(benefits,'Server manages training membership entitlement.');check.checked=!!p.enabled;
    for(const e of [name,version,date,benefits])disable(e,'Only current plan price, duration and enabled status are configurable.');
    const preview=()=>{const as=$('main aside');text($('h2',as),'Fitvyn Pro');text($('p.tabular-nums',as),rupees(Math.round(Number(price.value)*100))+' / '+(duration.value||'—')+' days');text($$('p',as)[1],'Membership pricing only. Provider checkout remains disabled.');
      const checks=$$('div.liquid-card p',as);text(checks[0],Number(price.value)>=1?'Price ≥ ₹1':'Price must be ≥ ₹1');text(checks[1],Number(duration.value)>=1&&Number(duration.value)<=365?'Valid duration':'Duration must be 1–365 days');text(checks[2],'Changes apply now; future scheduling unavailable.');};
    price.addEventListener('input',preview);duration.addEventListener('input',preview);preview();
    const save=async()=>{const pricePaise=Math.round(Number(price.value)*100),periodDays=Number(duration.value);if(!Number.isSafeInteger(pricePaise)||pricePaise<100||pricePaise>10000000||!Number.isInteger(periodDays)||periodDays<1||periodDays>365)throw Error('Enter valid price and duration.');const step=await creds();if(!step)return;await api('verify','POST',step);await api('plan','PUT',{pricePaise,periodDays,enabled:check.checked});toast('Pricing updated and audited.');go(205);};
    action(find('Publish with MFA'),save);formSubmit($('form'),save);
  }
  async function couponsPage(){
    const template=rowTemplate($('table'));let items=[],filter='active',query='';
    const kind=x=>x.kind==='percent'?count(x.value)+'% off':rupees(x.value)+' off';
    const render=()=>{const now=Date.now();const matched=items.filter(x=>String(x.code).toLowerCase().includes(query.toLowerCase())&&(
      filter==='active'?x.enabled&&Date.parse(x.expiresAt)>now:
      filter==='expired'?Date.parse(x.expiresAt)<=now:
      filter==='disabled'?!x.enabled:false));
      fillRows(matched.map(c=>[c.code,kind(c),count(c.uses)+' / '+count(c.maxUses),'Until '+dt(c.expiresAt),cell=>{
        const oldLink=$('a',cell)?.cloneNode(true),oldCopy=$('button',cell)?.cloneNode(true);cell.replaceChildren();
        if(oldLink){text(oldLink,'Report');cell.append(oldLink);action(oldLink,()=>go(209,{code:c.code}));}
        const edit=document.createElement('button');edit.type='button';edit.className=oldCopy?.className||'text-light-secondary underline';edit.textContent='Edit';cell.append(edit);action(edit,()=>go(208,{code:c.code}));
        if(oldCopy){cell.append(oldCopy);action(oldCopy,async()=>{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(c.code);toast('Coupon code copied.');}else toast('Coupon code: '+c.code);});}
      }]),template);};
    for(const tab of ['Active','Scheduled','Expired','Disabled']){const b=find(tab);if(tab==='Scheduled'){disable(b,'Scheduled activation dates are not supported.');continue;}action(b,()=>{filter=tab.toLowerCase();render();});}
    const search=$('input[type=search]');search.addEventListener('input',()=>{query=search.value;render();});
    const a=await api('coupons'); items=arr(a.items||a.coupons||a);render();
  }
  async function couponEditor(){
    const code=field('Coupon Code'),kind=field('Discount Type'),amt=field('Value'),max=field('Max Total Uses'),limit=field('Per-Account Limit'),elig=field('Eligibility Scope (No Private User Lookup)'),notes=field('Internal Admin Notes');
    const {wrap:expiryWrap,input:expiry}=newField('Expiry date','date','',{required:true});
    $('form').insertBefore(expiryWrap,labels('Internal Admin Notes'));
    setOptions(kind,[['percent','Percent (%)'],['fixed','Fixed INR (₹)'],['free','Free Activation (100%)']]);
    setOptions(elig,[['all','All Eligible Fitvyn Accounts'],['first','New Subscribers Only']]);
    value(limit,'1');disable(limit,'A coupon can be redeemed once per account.');value(notes,'');disable(notes,'Internal notes are not stored by the current service.');
    const plan=(await api('plan')).plan;
    let existing=null;
    if(params.code){const r=await api('coupons');existing=arr(r.items||r.coupons||r).find(x=>x.code===params.code);if(!existing)throw Error('Coupon not found.');}
    if(existing){value(code,existing.code);value(kind,existing.kind);value(amt,existing.kind==='fixed'?Number(existing.value)/100:existing.value);value(max,existing.maxUses);value(expiry,isoDate(existing.expiresAt));value(elig,existing.eligibility);for(const e of [code,kind,amt,elig])disable(e,'The discount and eligibility are immutable after issuance.');
      const toggle=newField('Coupon status','text',existing.enabled?'enabled':'disabled',{options:[['enabled','Enabled'],['disabled','Disabled']]});$('form').append(toggle.wrap);toggle.input.id='fv-coupon-enabled';
      text(find('Activate Coupon'),'Save Coupon');
    }else{
      value(code,'');value(amt,'');value(max,'');value(expiry,'');value(kind,'percent');value(elig,'all');
      expiry.min=today();
    }
    action(find('Generate'),()=>{if(existing){toast('Cannot change an existing code.');return;}const bytes=crypto.getRandomValues(new Uint8Array(6));value(code,'FV'+Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('').toUpperCase());preview();});
    const preview=()=>{if(kind.value==='free'){value(amt,'100');amt.disabled=true;}else if(!existing)amt.disabled=false;
      const val=Number(amt.value);const discount=kind.value==='fixed'?Math.round(val*100):Math.floor(plan.pricePaise*(kind.value==='free'?100:val)/100);
      const as=$('main aside');text($('h2',as),code.value.trim()||'Coupon preview');const parts=$$('div.flex.items-baseline span',as);text(parts[0],'Current plan ('+rupees(plan.pricePaise)+')');text(parts[1],Number.isFinite(discount)&&discount>=0?rupees(Math.max(0,plan.pricePaise-discount)):'—');};
    for(const e of [kind,code,amt])e?.addEventListener('input',preview);preview();
    const save=async()=>{
      const expiresAt=expiry.value?new Date(expiry.value+'T23:59:59Z').toISOString():null;
      const maxUses=Number(max.value);
      if(!expiresAt||Date.parse(expiresAt)<=Date.now()||!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>1000000)throw Error('Enter a future expiry and valid redemption limit.');
      if(existing){await api('coupons/edit','PUT',{code:existing.code,expiresAt,maxUses,enabled:$('#fv-coupon-enabled')?.value==='enabled'});}
      else{const normalized=code.value.trim().toUpperCase();const k=kind.value==='free'?'percent':kind.value;const v=k==='fixed'?Math.round(Number(amt.value)*100):Number(amt.value);
        if(!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(normalized)||!Number.isSafeInteger(v)||v<1||v>(k==='percent'?100:10000000))throw Error('Enter valid code and discount value.');
        await api('coupons','POST',{code:normalized,kind:k,value:v,maxUses,eligibility:elig.value,expiresAt});}
      toast(existing?'Coupon updated and audited.':'Coupon created and audited.');go(207);
    };
    action(find(existing?'Save Coupon':'Activate Coupon'),save);formSubmit($('form'),save);
  }
  async function reportPage(){
    const template=rowTemplate($('table'));
    for(const x of ['Total Redemptions','Discounted Value','Renewal Conversion','Rejected Attempts'])bareMetric(x,'—');
    const h=$$('header span').find(e=>words(e).startsWith('Code:'));text(h,params.code?'Code: '+String(params.code)+' · Aggregate Only':'All coupons · Aggregate Only');
    const d=await api('coupon-utilization');const items=arr(d.items).filter(x=>!params.code||x.code===params.code);
    const sum=k=>items.reduce((n,x)=>n+Number(x[k]||0),0);
    bareMetric('Total Redemptions',count(sum('activations'))+' / '+count(sum('maxUses')));
    bareMetric('Discounted Value',rupees(sum('discountPaise')));
    // Current server exposes coupon totals only. Render actual per-coupon aggregates
    // in the same table rather than fabricated daily/renewal histories.
    replaceLeaf('Daily Redemption Breakdown','Coupon Redemption Breakdown');
    $$('thead th').forEach((e,i)=>text(e,['Coupon','Activations','Redemption Limit','Discounted Value'][i]));
    fillRows(items.map(x=>[x.code,count(x.activations),count(x.maxUses),rupees(x.discountPaise)]),template);
    action(find('Export Aggregate CSV'),()=>csv('fitvyn-coupon-utilization.csv',['Code','Activations','Max uses','Discount (paise)'],items.map(x=>[x.code,x.activations,x.maxUses,x.discountPaise])));
  }
  async function cataloguePage(){
    const section=$('main > section'),tmpl=$('article',section)?.cloneNode(true);section.replaceChildren();
    let filter='all',items=[];
    const render=()=>{section.replaceChildren();const selected=items.filter(x=>filter==='all'||x.status===filter);if(!selected.length){const p=document.createElement('p');p.className='font-body text-body-sm text-light-on-surface-variant';p.textContent='No training plans in this view.';section.append(p);}
      for(const x of selected){const c=tmpl.cloneNode(true);const spans=$$('span',c);text(spans[0],String(x.status||'draft')+' · v'+count(x.version));text(spans[1],'Membership');text($('h2',c),x.title);text($('p',c),x.sport+' · '+count(x.weeks)+' weeks · '+String(x.goal||''));const link=$('a',c);text(link,x.status==='published'?'Review / edit plan':'Continue editing');action(link,()=>go(211,{id:x.id}));section.append(c);}};
    for(const b of buttons($('main > div'))){const title=words(b);if(title.startsWith('All')){action(b,()=>{filter='all';render();});text(b,'All');}
      else if(title==='In Review'){disable(b,'A separate review queue is not supported; save drafts or publish.');}
      else action(b,()=>{filter=title.toLowerCase();render();});}
    const d=await api('catalogue');items=arr(d.items);const all=find('All');if(all)text(all,'All ('+items.length+')');render();
  }
  const sports=[['Run','Running'],['Cycle','Cycling'],['Walk','Walking'],['Hike','Hiking']];
  const sportName=s=>sports.find(([v])=>v===s)?.[1]||s||'—';
  async function catalogueEditor(){
    const title=$('#plan-title'),sport=$('#plan-sport'),weeks=$('#plan-weeks'),tier=$('#plan-tier');
    setOptions(sport,sports);setOptions(tier,[['membership','Pro Membership']]);disable(tier,'Current catalogue requires active membership for sessions.');
    const meta=$('main section > div');const desc=newField('Plan description','text','',{required:true});const goal=newField('Training goal','text','',{required:true});meta.append(desc.wrap,goal.wrap);
    const container=$('main section > div:nth-child(2) > div:nth-child(2)');const tmpl=container?.firstElementChild?.cloneNode(true);container?.replaceChildren();
    let item=params.id?(await api('catalogue/'+encodeURIComponent(params.id))).item:null,sessions=arr(item?.sessions).map(s=>({...s}));
    value(title,item?.title||'');value(sport,item?.sport||'Run');value(weeks,item?.weeks||'');value(goal.input,item?.goal||'');value(desc.input,item?.description||'');
    const head=$('header p');text(head,item?item.title+' · v'+item.version+' ('+item.status+')':'New training plan');
    const scheduleTitle=$$('main section h2').find(x=>words(x).includes('Workout Schedule'));const syncWeeks=()=>text(scheduleTitle,'Workout Schedule'+(weeks.value?' · '+weeks.value+' weeks':''));weeks.addEventListener('input',syncWeeks);syncWeeks();
    const checkboxes=$$('main aside input[type=checkbox]');const checklist=['Sessions reviewed for the target sport','Workout durations and instructions reviewed','I have reviewed the plan before publishing'];
    checkboxes.forEach((e,i)=>{e.checked=false;const parent=e.parentElement;for(const n of parent.childNodes)if(n.nodeType===Node.TEXT_NODE)n.textContent=' '+checklist[i];});
    replaceLeaf('Publishing v4 creates an immutable snapshot and records an entry in VEYLQON Audit History.','Publishing updates the real catalogue, records an audit entry, and leaves enrolled personal plans unchanged.');
    const render=()=>{container.replaceChildren();if(!sessions.length){const p=document.createElement('p');p.className='font-body text-body-sm text-light-on-surface-variant';p.textContent='No workouts yet. Add sessions.';container.append(p);}for(let i=0;i<sessions.length;i++){const s=sessions[i],r=tmpl.cloneNode(true);const paragraphs=$$('p',r);text(paragraphs[0],'Week '+s.week+' · Day '+s.day+' — '+s.title);text(paragraphs[1],s.minutes+' min · '+s.distanceKm+' km · '+s.intensity+' · '+s.instructions);text($('span',r),'Draft session');addButton(r,'Edit',async()=>{const changed=await sessionDialog(s);if(changed){sessions[i]=changed;render();}},true);addButton(r,'Remove',()=>{sessions.splice(i,1);render();},true);container.append(r);}};
    const sessionDialog=async(s={})=>{const d=await ask('Workout session',[
      {key:'week',label:'Week',type:'number',initial:s.week||1,required:true},{key:'day',label:'Day (1–7)',type:'number',initial:s.day||1,required:true},
      {key:'title',label:'Workout title',initial:s.title||'',required:true},{key:'minutes',label:'Duration (minutes)',type:'number',initial:s.minutes??30,required:true},
      {key:'distanceKm',label:'Distance (km)',type:'number',initial:s.distanceKm??0,required:true},
      {key:'intensity',label:'Intensity',initial:s.intensity||'Easy',options:['Rest','Easy','Moderate','Hard'].map(x=>[x,x])},{key:'instructions',label:'Instructions',initial:s.instructions||'',required:true}
    ],'Save session');if(!d)return null;const v={...d,week:Number(d.week),day:Number(d.day),minutes:Number(d.minutes),distanceKm:Number(d.distanceKm)};
      if(!Number.isInteger(v.week)||v.week<1||!Number.isInteger(v.day)||v.day<1||v.day>7||!Number.isFinite(v.minutes)||v.minutes<0||!Number.isFinite(v.distanceKm)||v.distanceKm<0)throw Error('Enter valid week, day, time and distance.');return v;};
    const add=buttons(document).find(e=>words(e).includes('Add Session'));action(add,async()=>{const s=await sessionDialog();if(s){sessions.push(s);render();}});
    render();
    const save=async(publish)=>{
      const n=Number(weeks.value);if(!title.value.trim()||!goal.input.value.trim()||!desc.input.value.trim()||!Number.isSafeInteger(n)||n<1||n>52||!sessions.length||sessions.some(x=>x.week>n))throw Error('Enter complete title, goal, description, duration and workout schedule.');
      if(publish&&checkboxes.some(e=>!e.checked))throw Error('Complete the review checklist before publishing.');
      const body={title:title.value.trim(),description:desc.input.value.trim(),sport:sport.value,goal:goal.input.value.trim(),weeks:n,sessions};
      const r=item?await api('catalogue/'+encodeURIComponent(item.id),'PUT',{...body,version:item.version}):await api('catalogue','POST',body);
      item=r.item||r;
      if(!item?.id)throw Error('Unexpected response; refresh before trying again.');
      if(publish){await api('catalogue/'+encodeURIComponent(item.id)+'/publication','POST',{status:'published',version:item.version,confirmed:true});}
      toast(publish?'Plan published.':'Plan saved.');go(210);
    };
    action(find('Save Draft'),()=>save(false));
    const pub=buttons(document).find(b=>words(b).startsWith('Approve & Publish'));text(pub,'Approve & Publish');action(pub,()=>save(true));
  }
  async function challengesPage(){
    const template=rowTemplate($('table'));for(const label of ['Active Public Challenges','Opted-In Participants (Aggregate)','Scheduled Upcoming'])bareMetric(label,'—');
    const r=await api('challenges'),items=arr(r.items);
    const now=Date.now();const live=x=>x.status==='published'&&Date.parse(x.startsAt)<=now&&Date.parse(x.endsAt)>now;
    bareMetric('Active Public Challenges',count(items.filter(live).length));bareMetric('Scheduled Upcoming',count(items.filter(x=>x.status==='published'&&Date.parse(x.startsAt)>now).length));
    const participants=items.map(x=>x.participants);if(participants.length&&participants.every(x=>Number.isFinite(Number(x))&&x!==null))bareMetric('Opted-In Participants (Aggregate)',count(participants.reduce((s,x)=>s+Number(x),0)));
    fillRows(items.map(x=>[x.title,sportName(x.sport)+' · '+count(x.target)+' km',dt(x.startsAt)+' – '+dt(x.endsAt),count(x.participants),x.status,cell=>{
      const edit=$('a',cell)||document.createElement('a');if(!edit.parentNode)cell.append(edit);text(edit,'Edit');action(edit,()=>go(213,{id:x.id}));
    }]),template);
  }
  async function challengeEditor(){
    const title=$('#ch-title'),sport=$('#ch-sport'),target=$('#ch-goal'),start=$('#ch-start'),end=$('#ch-end'),rules=$('#ch-rules');
    setOptions(sport,sports);target.type='number';target.min='0.1';target.step='0.1';target.placeholder='Target distance (km)';
    const goal=$('label[for="ch-goal"]');text(goal,'Completion target (km)');
    let item=params.id?(await api('challenges/'+encodeURIComponent(params.id))).item:null;
    value(title,item?.title||'');value(sport,item?.sport||'Run');value(target,item?.target||'');value(start,isoDate(item?.startsAt));value(end,isoDate(item?.endsAt));value(rules,item?.description||'');
    const save=async(publish)=>{
      if(!title.value.trim()||!rules.value.trim()||!start.value||!end.value||!Number.isFinite(Number(target.value))||Number(target.value)<=0)throw Error('Enter title, rules, distance and date range.');
      const startsAt=new Date(start.value+'T00:00:00Z').toISOString(),endsAt=new Date(end.value+'T23:59:59Z').toISOString();
      if(Date.parse(endsAt)<=Date.parse(startsAt))throw Error('End date must be after start date.');
      const body={title:title.value.trim(),description:rules.value.trim(),sport:sport.value,kind:'Challenge',metric:'distanceKm',target:Number(target.value),startsAt,endsAt};
      const r=item?await api('challenges/'+encodeURIComponent(item.id),'PUT',{...body,version:item.version}):await api('challenges','POST',body);
      item=r.item||r;if(!item?.id)throw Error('Unexpected response; reload before retrying.');
      if(publish)await api('challenges/'+encodeURIComponent(item.id)+'/publication','POST',{status:'published',version:item.version,confirmed:true});
      toast(publish?'Challenge published.':'Challenge draft saved.');go(212);
    };
    const b=find('Publish Challenge');action(b,()=>save(true));
    if(b?.parentElement)addButton(b.parentElement,'Save draft',()=>save(false),true);
    if(item&&item.status==='published'&&b?.parentElement)addButton(b.parentElement,'Archive',async()=>{const ok=await ask('Archive challenge',[],'Archive','Archive removes the challenge from public discovery without deleting existing participant records.');if(ok!==null){await api('challenges/'+encodeURIComponent(item.id)+'/publication','POST',{status:'archived',version:item.version,confirmed:true});go(212);}},true);
  }
  async function moderationPage(){
    const section=$('main > section'),tmpl=$('article',section)?.cloneNode(true);section.replaceChildren();
    let items=[],filter='all';
    const render=()=>{section.replaceChildren();const open=items.filter(x=>!x.hidden);const list=open.filter(x=>filter==='all'||x.kind===filter);const badge=$$('header span').find(e=>/Open Reports$/.test(words(e)));text(badge,count(open.length)+' Open Reports');
      if(!list.length){const e=document.createElement('p');e.className='font-body text-body-sm text-light-on-surface-variant';e.textContent='No reported public content in this view.';section.append(e);}
      for(const x of list){const card=tmpl.cloneNode(true);const spans=$$('span',card);text(spans[0],x.reason||'Public content report');text(spans[1],String(x.kind)+' · '+dt(x.created));text($$('p',card)[0],String(x.excerpt||'Public excerpt unavailable'));text($$('p',card)[1],count(x.reports)+' report(s) · Public surface');const [dismiss,hide]=buttons(card);
       // Backend records visibility only. A report dismissal is not an API, so do not pretend.
       disable(dismiss,'Report dismissal is not supported by this service.');text(hide,'Hide public content');
       action(hide,async()=>{const decision=await ask('Hide reported public content',[{key:'reason',label:'Reason',options:['spam','harassment','unsafe','misleading','other'].map(x=>[x,x]),initial:'other'}],'Hide','This records a separate visibility decision. It does not delete or modify the athlete\'s content or private account.');if(!decision)return;await api('moderation','POST',{target:x.target,kind:x.kind,hidden:true,reason:decision.reason,confirmed:true});await load();toast('Public content hidden; decision audited.');});
       section.append(card);}};
    const load=async()=>{const r=await api('moderation');items=arr(r.items);render();};
    for(const b of buttons($('main > div'))){const t=words(b);if(t.startsWith('All Open')){text(b,'All Open');action(b,()=>{filter='all';render();});}
      else if(t.startsWith('Public Comments')){text(b,'Public Comments');action(b,()=>{filter='comment';render();});}
      else{text(b,'Public Posts');action(b,()=>{filter='post';render();});}}
    replaceLeaf('7 Open Reports','Open Reports');await load();
  }
  async function diagnosticsPage(){
    const cards=$$('main > section:first-of-type > div');
    for(const c of cards){text($$('span',c)[1],'—');for(const e of $$('p',c))text(e,'Unavailable');}
    const incident=$('main > section:nth-of-type(2) > div');if(incident){text($$('p',incident)[0],'Incident history unavailable');text($$('p',incident)[1],'No telemetry provider is connected.');text($('span',incident),'—');}
    const load=async()=>{const d=await api('diagnostics');const row=(i,status,reading,detail)=>{const c=cards[i];text($$('span',c)[1],status);text($$('p',c)[0],reading);text($$('p',c)[1],detail);};
       row(0,d.mfaConfigured?'Configured':'Unavailable','—','No auth latency metric collected');
       row(1,d.database==='reachable'?'Reachable':'Unavailable',d.databaseProbeMs!=null?count(d.databaseProbeMs)+' ms':'—','Database probe only');
       row(2,d.payments==='not_configured'?'Not configured':'Unavailable','—','Merchant/webhook metrics unavailable');
       row(3,'Unavailable','—','Map provider probe not configured');
       if(incident)text($$('p',incident)[1],'Checked '+dt(d.checkedAt)+' · '+String(d.status||'unknown'));
    };
    const refresh=buttons().find(e=>words(e).includes('Refresh Probes'));action(refresh,load);await load();
  }
  function humanDetail(d){if(!d||typeof d!=='object')return '—';for(const k of ['code','target','id','operator','planId','challengeId'])if(typeof d[k]==='string')return d[k];return '—';}
  async function auditPage(){
    const template=rowTemplate($('table'));let filter='all',query='',items=[];
    const render=()=>fillRows(items.filter(x=>(filter==='all'||(filter==='billing'?/plan|coupon|billing|receipt/i.test(x.action):/admin|mfa|enrollment|role/i.test(x.action)))&&[x.action,x.actor,humanDetail(x.detail)].join(' ').toLowerCase().includes(query.toLowerCase())).map(x=>[dt(x.created),x.actor,x.action,humanDetail(x.detail),/mfa|invited|role_changed/.test(x.action)?'Step-up / MFA':'Session MFA']),template);
    const input=$('input[type=search]');input?.addEventListener('input',()=>{query=input.value;render();});
    action(find('Billing & Plans'),()=>{filter=filter==='billing'?'all':'billing';render();});action(find('Access & MFA'),()=>{filter=filter==='access'?'all':'access';render();});
    const d=await api('audit');items=arr(d.items);render();
  }
  const roleOptions=[['operator','Operator'],['reviewer','Reviewer'],['viewer','Viewer']];
  async function rolesPage(){
    const cards=$$('main > section:first-of-type > div');const template=rowTemplate($('table'));
    cards.forEach((c,i)=>{text($('h2',c),['Owner','Operator','Reviewer'][i]);text($('span',c),'—');text($('p',c),['All product-scoped permissions; fresh MFA for admin grants.','Billing, training, challenges, moderation and diagnostics; no admin grants.','Read overview and handle public moderation only.'][i]);});
    const r=await api('roles'),items=arr(r.items);
    cards.forEach((c,i)=>text($('span',c),count(items.filter(x=>x.role===['owner','operator','reviewer'][i]&&x.enabled).length)+' operators'));
    fillRows(items.map(x=>[x.owner,x.role,x.status==='active'?'Enrolled TOTP':'Enrollment pending',dt(x.activated||x.created),cell=>{
      const b=$('button',cell);if(x.role==='owner'||currentRole!=='owner'){disable(b,'Only the bootstrap owner can manage other roles.');return;}
      action(b,async()=>{const d=await ask('Manage operator '+x.owner,[{key:'role',label:'Assigned role',options:roleOptions,initial:x.role},{key:'enabled',label:'Access status',options:[['true','Enabled'],['false','Disabled']],initial:String(!!x.enabled)},{key:'password',label:'Your password',type:'password',required:true},{key:'code',label:'Fresh authenticator code',required:true,maxLength:6,inputmode:'numeric'}],'Confirm','Role changes are limited to Fitvyn and recorded in the audit log.');if(!d)return;await api('roles/change','POST',{owner:x.owner,role:d.role,enabled:d.enabled==='true',confirmed:true,password:d.password,code:d.code});toast('Role updated and audited.');go(217);});
    }]),template);
    if(currentRole!=='owner')disable($$('header a').find(a=>words(a).includes('Invite Admin')),'Only the owner can invite administrators.');
  }
  async function invitePage(){
    const email=$('#inv-email'),role=$('#inv-role'),mfa=$('#inv-mfa'),code=$('#inv-stepup');
    text($('label[for="inv-email"]'),'Registered verified email');email.placeholder='operator@example.com';role.required=true;setOptions(role,roleOptions);setOptions(mfa,[['totp','Authenticator app (TOTP)']]);disable(mfa,'TOTP enrollment is mandatory. Hardware-key enrollment is not configured.');
    const send=async()=>{const address=email.value.trim(),c=code.value.trim();if(!address||!/^\d{6}$/.test(c))throw Error('Enter a verified account email and fresh authenticator code.');
      const p=await ask('Re-enter account password',[{key:'password',label:'Your password',type:'password',required:true}],'Create invitation','The recipient must already have a verified VEYLQON user account. This creates an enrollment token; it does not email it.');if(!p)return;code.value='';
      const d=await api('invite','POST',{email:address,role:role.value,password:p.password,code:c});
      // Enrollment token is shown only in local DOM, never to toast, storage or logs.
      const as=$('main aside > div')||$('main aside');const el=document.createElement('div');el.className='p-4 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant font-body text-body-sm text-light-on-surface';const tip=document.createElement('p');tip.textContent='Enrollment token created. Share securely with the named recipient; expires '+dt(d.expiresAt)+'. No email has been sent.';const t=document.createElement('p');t.className='font-mono break-all';t.textContent=d.enrollmentToken||'';el.append(tip,t);as.append(el);const b=find('Send Invite');if(b){text(b,'Invitation created');disable(b,'The token is already issued.');}
    };
    action(find('Send Invite'),send);
  }
  const screens={202:servicePage,203:overviewPage,204:revenuePage,205:plansPage,206:planEditor,207:couponsPage,208:couponEditor,209:reportPage,210:cataloguePage,211:catalogueEditor,212:challengesPage,213:challengeEditor,214:moderationPage,215:diagnosticsPage,216:auditPage,217:rolesPage,218:invitePage};
  const permission={203:'overview',204:'billing',205:'billing',206:'billing',207:'billing',208:'billing',209:'billing',210:'training',211:'training',212:'challenges',213:'challenges',214:'moderation',215:'diagnostics',216:'audit',217:'admins',218:'admins'};
  async function start(){
    // Stop exported prototype navigation, including any relative hrefs, before user interaction.
    scrubShell();
    if(screen===201){await authPage();leftovers();return;}
    document.body.style.visibility='hidden';
    try{
      access=await api('access');if(!access?.admin||!access.mfaVerified){login();return;}
      const sv=await api('services');const fit=arr(sv?.services).find(x=>x.id==='fitvyn'&&x.available===true);
      if(!fit){login();return;}
      currentRole=fit.role||access.role||'operator';
      const need=permission[screen];if(need&&Array.isArray(fit.permissions)&&!fit.permissions.includes(need)){toast('Your Fitvyn administrator role does not permit this section.');go(202);return;}
      const expires=Date.parse(access.mfaExpiresAt);
      if(Number.isFinite(expires)){if(expires<=Date.now()){login();return;}expiryTimer=setTimeout(lock,Math.min(expires-Date.now(),2147483647));}
      // Render from authenticated server responses. If any initial load fails,
      // keep the original data hidden rather than leaking preview values.
      await screens[screen]();nav();leftovers();reveal();
    }catch(e){if(screen!==202){toast(message(e));go(202);}else{toast(message(e));login();}}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
