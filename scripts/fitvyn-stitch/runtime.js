/* VEYLQON Fitvyn: trusted integration runtime for exported Stitch screens. */
(function () {
  'use strict';
  const root=document.documentElement, native=!!window.ReactNativeWebView;
  const meta=Number(document.querySelector('meta[name="fitvyn-screen"]')?.content);
  const boot=window.__FV_BOOT||{};
  const screen=Number(boot.screen)||meta;
  const admin=screen>=201;
  const allowed=n=>Number.isInteger(n)&&(admin?n>=201&&n<=218:n>=1&&n<=118);
  let params=boot.params||{}, theme=boot.theme==='dark'?'dark':'light', themePreference=boot.themePreference||boot.theme||'light', ready=false, seq=0, navigated=false, themeBusy=null;
  const motion=window.__fitvynPulse?.create({screen,boot});
  const pending=new Map(), state=Object.assign(Object.create(null),boot.state||{});
  const cachedReads=new Map(),freshListeners=new Map(),earlyFresh=new Map(),lateFresh=new Map();
  const safeStateKey=k=>typeof k==='string'&&/^[a-z][a-z0-9_.-]{0,45}$/i.test(k)&&!/pass|token|otp|secret|credential|cookie|authorization|session/i.test(k);
  if(!native){
    try { const p=JSON.parse(sessionStorage.getItem('fv.admin.next')||'null'); if(p&&p.screen===screen){params=p.params||{};sessionStorage.removeItem('fv.admin.next');} theme=localStorage.getItem('fv.admin.theme')==='dark'?'dark':'light'; }catch{}
  }
  function transmit(kind,fields={}){
    if(!native)return Promise.reject(Error('Device action unavailable in this browser.'));
    const id='fv-'+Date.now().toString(36)+'-'+(++seq);
    return new Promise((resolve,reject)=>{
      const feedback=motion?.markAction(kind,fields);
      const timer=setTimeout(()=>{pending.delete(id);feedback?.(false);reject(Error('Request timed out; check the result before trying again.'));},60000);
      pending.set(id,{resolve,reject,timer,feedback,kind,fields});
      try{window.ReactNativeWebView.postMessage(JSON.stringify({id,kind,...fields}));}catch(err){clearTimeout(timer);pending.delete(id);feedback?.(false);reject(err)}
    });
  }
  window.__fitvynReceive=function (msg){
    if(!msg||typeof msg.id!=='string')return;
    const p=pending.get(msg.id);if(!p)return;pending.delete(msg.id);clearTimeout(p.timer);
    p.feedback?.(!!msg.ok,msg.data);
    if(msg.ok&&p.kind==='api'&&p.fields?.path==='/api/health/fitvyn/preferences')motion?.setReduced(msg.data?.settings?.reduceMotion);
    if(msg.ok){if(msg.cache?.path){const path=msg.cache.path;cachedReads.set(path,msg.cache.state);if(earlyFresh.has(path)){const fresh=earlyFresh.get(path);earlyFresh.delete(path);setTimeout(()=>window.__fitvynFresh(fresh),0)}else if(msg.cache.state!=='fresh')cacheStatus();}p.resolve(msg.data);}else p.reject(Object.assign(Error(typeof msg.error==='string'?msg.error:msg.error?.message||'Request failed.'),{status:Number(msg.status)||Number(msg.error?.status)||undefined}));
  };
  // Cached pages render normally; a background sync never blanks the screen.
  // Specific read-only widgets can update in place; other changed data offers
  // an explicit refresh rather than remounting a form or duplicating writes.
  function cacheStatus(){
    if(!native||!document.body)return;
    const values=[...cachedReads.values()];
    let el=document.getElementById('fv-cache-status');
    if(!values.some(x=>['refreshing','changed','offline'].includes(x))){el?.remove();return}
    if(!el){el=document.createElement('div');el.id='fv-cache-status';el.dataset.fvBound='true';el.setAttribute('role','status');
      Object.assign(el.style,{position:'fixed',bottom:'88px',left:'50%',transform:'translateX(-50%)',zIndex:'40',display:'flex',alignItems:'center',gap:'8px',padding:'7px 12px',borderRadius:'20px',background:'var(--fv-cache-bg,#26382e)',color:'#fff',boxShadow:'0 3px 14px #0003',fontSize:'12px',maxWidth:'90vw'});
      const label=document.createElement('span');label.dataset.fvCacheLabel='true';const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Refresh';refresh.dataset.fvBound='true';refresh.setAttribute('aria-label','Refresh Fitvyn data');Object.assign(refresh.style,{padding:'4px 8px',border:'1px solid #ffffff70',borderRadius:'12px',color:'inherit'});refresh.addEventListener('click',()=>{refresh.disabled=true;transmit('native',{action:'cache.refresh',payload:{}}).catch(e=>{refresh.disabled=false;toast(e)})});el.append(label,refresh);document.body.append(el)}
    el.querySelector('[data-fv-cache-label]').textContent=values.includes('offline')?'Saved data · offline':values.includes('changed')?'New data available':'Updating saved data…';
    el.querySelector('button').hidden=!values.some(x=>x==='changed'||x==='offline');
  }
  window.__fitvynFresh=function(update){
    if(!native||!update||typeof update.path!=='string')return;
    const path=update.path;
    if(!cachedReads.has(path)){if(earlyFresh.size<30)earlyFresh.set(path,update);return}
    if(!update.ok){
      if(update.status===403||update.status===404){const main=document.querySelector('main');if(main){main.replaceChildren();const msg=document.createElement('p');msg.textContent='This saved data is no longer available. Refresh or return to Home.';msg.style.padding='24px';main.append(msg);}}
      cachedReads.set(path,'offline');cacheStatus();return;
    }
    const listeners=freshListeners.get(path)||[];
    let updated=false;
    if(update.changed&&Object.hasOwn(update,'data')){if(listeners.length){for(const cb of listeners)try{cb(update.data);updated=true}catch{}}else if(lateFresh.size<30)lateFresh.set(path,update);}
    cachedReads.set(path,update.changed&&!updated?'changed':'fresh');cacheStatus();
  };
  function onFresh(path,callback){if(typeof path!=='string'||typeof callback!=='function')return;const ls=freshListeners.get(path)||[];ls.push(callback);freshListeners.set(path,ls);if(lateFresh.has(path)){const update=lateFresh.get(path);lateFresh.delete(path);window.__fitvynFresh(update);}}
  const q=s=>typeof s==='string'?document.querySelector(s):s;
  const qa=s=>typeof s==='string'?Array.from(document.querySelectorAll(s)):(s?[s]:[]);
  let toastTimer;
  function toast(value){
    const msg=String(value?.message||value||'Not available.').slice(0,220);
    let el=document.getElementById('fitvyn-toast')||document.querySelector('[role="status"][data-fv-toast]');
    if(!el){el=document.createElement('div');el.id='fitvyn-toast';el.className='fixed bottom-24 left-1/2 -translate-x-1/2 rounded-full px-5 py-3 bg-forest-charcoal text-off-white text-label-md z-50 shadow-lg';el.setAttribute('role','status');document.body.appendChild(el)}
    el.textContent=msg;el.hidden=false;el.classList.remove('hidden');el.classList.add('is-visible');el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>{el.classList.remove('is-visible');el.style.display='none';},3900);
  }
  function api(path,method='GET',body){
    if(typeof path!=='string'||!path.startsWith('/api/')||path.startsWith('//')||/[\r\n\\]/.test(path)||path.includes('..'))return Promise.reject(Error('Invalid request path'));
    method=String(method||'GET').toUpperCase();
    if(!['GET','POST','PUT','PATCH','DELETE'].includes(method))return Promise.reject(Error('Unsupported request'));
    if(native)return transmit('api',{path,method,body});
    if(!admin)return Promise.reject(Error('Open Fitvyn in the Android app.'));
    const url=new URL(path,location.origin);if(url.origin!==location.origin)return Promise.reject(Error('Invalid request destination'));
    return fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})}).then(async r=>{
      let data=null;try{data=await r.json()}catch{}
      if(!r.ok)throw Object.assign(Error(data?.message||data?.error||'Request failed ('+r.status+').'),{status:r.status});
      return data;
    });
  }
  function go(next,args={}){
    next=Number(next);if(!allowed(next)){toast('This screen is not available.');return Promise.resolve(false)}
    if(navigated)return Promise.resolve(false);
    navigated=true;
    if(native)return transmit('navigate',{screen:next,params:args}).catch(e=>{navigated=false;toast(e);return false});
    try{sessionStorage.setItem('fv.admin.next',JSON.stringify({screen:next,params:args}));}catch{}
    location.assign('/fitvyn-admin/'+next+'/index.html');return Promise.resolve(true);
  }
  function back(){
    if(native)return transmit('native',{action:'navigation.back',payload:{}}).catch(toast);
    if(document.referrer&&document.referrer.startsWith(location.origin+'/fitvyn-admin/'))history.back();else go(201);
  }
  function applyTheme(mode){
    theme=mode==='dark'?'dark':'light';root.classList.toggle('dark',theme==='dark');
    document.querySelectorAll('[data-theme-toggle]').forEach(btn=>{btn.setAttribute('aria-pressed',String(theme==='dark'));btn.setAttribute('aria-label','Switch to '+(theme==='dark'?'light':'dark')+' mode'); const icon=btn.querySelector('.material-symbols-outlined');if(icon)icon.textContent=theme==='dark'?'light_mode':'dark_mode';const lbl=btn.querySelector('.liquid-theme-label');if(lbl)lbl.textContent=theme==='dark'?'Light':'Dark';});
  }
  async function setTheme(mode,event){
    if(!['light','dark','system'].includes(mode))return;
    if(themeBusy)return themeBusy;
    const next=mode==='system'?(typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):mode;
    if(admin){applyTheme(next);themePreference=mode;if(native)transmit('native',{action:'theme.set',payload:{theme:mode}}).catch(toast);else try{localStorage.setItem('fv.admin.theme',next)}catch{}return next;}
    // Native appearance is persisted first; no second write from the settings
    // page, no success if the write fails, and no fabricated transition progress.
    const run=async()=>{
      let applied=next;
      if(native){const result=await transmit('native',{action:'theme.set',payload:{theme:mode}});if(!['light','dark'].includes(result?.theme))throw Error('Appearance was not saved.');applied=result.theme;}
      else {localStorage.setItem('fv.admin.theme',next);}
      themePreference=mode;
      if(applied===theme)return theme;
      if(motion)await motion.themeChange(applied,event,()=>applyTheme(applied));else applyTheme(applied);
      return applied;
    };
    themeBusy=run();try{return await themeBusy}finally{themeBusy=null}
  }
  function nativeAction(action,payload={}){
    if(native)return transmit('native',{action,payload});
    if(action==='auth.session')return api('/api/session');
    if(action==='auth.login')return api('/api/login','POST',{identifier:payload.identifier,password:payload.password,remember:false});
    if(action==='auth.signout')return api('/api/logout','POST',{});
    if(action==='theme.set')return setTheme(payload.theme);
    if(action==='navigation.back')return back();
    return Promise.reject(Error('This requires the Android app or an enabled provider.'));
  }
  function store(k,...args){
    if(!safeStateKey(k))return undefined;
    if(!args.length)return state[k];
    if(args[0]===undefined){delete state[k];if(native)transmit('state',{action:'remove',payload:{key:k}}).catch(()=>{});return;}
    const v=args[0];let serialized;try{serialized=JSON.stringify(v)}catch{return undefined}
    if(serialized?.length>8000)return undefined;
    state[k]=v;if(native)transmit('state',{action:'set',payload:{key:k,value:v}}).catch(()=>{});
    return v;
  }
  function on(selector,event,handler){
    let els;try{els=qa(selector)}catch{return 0}
    for(const el of els){el.setAttribute('data-fv-bound','true');el.addEventListener(event,ev=>{try{const r=handler(ev,el);if(r?.then)r.catch(toast);}catch(e){toast(e)}})}return els.length;
  }
  function text(selector,value){for(const el of qa(selector))el.textContent=value==null?'—':String(value);}
  function reveal(){ready=true;document.body.style.visibility='visible';root.classList.remove('fv-loading');motion?.ready();}
  window.FV={screen,params,user:boot.user||null,api,onFresh,native:nativeAction,go,back,toast,on,text,q,qa,state:store,setTheme,ready:reveal,get theme(){return theme},get themePreference(){return themePreference},isNative:native};
  applyTheme(theme);
  // Retain original button/field styling but disable example interactions unless wired.
  document.querySelectorAll('input[type=password],input[type=email],input[autocomplete=one-time-code],input[aria-label*="MFA"]').forEach(el=>{el.removeAttribute('value');el.value='';});
  window.addEventListener('click',ev=>{
    if(navigated||ev.defaultPrevented)return;
    const el=ev.target?.closest?.('button,a,[role=button],[role=tab],[data-toast],[data-fv-onclick]');
    if(!el||el.closest('[data-fv-bound=true]')||el.disabled||el.type==='submit')return;
    if(el.matches('a'))ev.preventDefault();
    if(el.hasAttribute('data-theme-toggle')){setTheme(theme==='dark'?'light':'dark',ev).catch(toast);return;}
    // Generic nav fallback only for exact approved icons and labels.
    if(!admin&&el.closest('nav')){
      const label=(el.getAttribute('aria-label')||el.innerText||'').trim().toLowerCase();
      const map={home:11,map:26,maps:26,record:36,social:70,profile:102,you:102};
      const name=Object.keys(map).find(k=>label===k||label.endsWith('\n'+k));if(name){go(map[name]);return;}
    }
    if(el.getAttribute('aria-label')?.toLowerCase()==='back'){back();return}
    toast('This action is unavailable until connected.');
  });
  window.addEventListener('submit',ev=>{if(!ev.defaultPrevented){ev.preventDefault();if(!ev.target?.closest?.('[data-fv-bound=true]'))toast('This action is unavailable until connected.')}});
  document.addEventListener('pointerdown',ev=>{
    if(motion?.reduced()||matchMedia('(prefers-reduced-motion: reduce)').matches||state.reducedMotion===true||root.classList.contains('reduce-motion'))return;
    const el=ev.target?.closest?.('button,.liquid-card,[role=tab]');if(!el||el.disabled)return;
    const rect=el.getBoundingClientRect(),size=Math.max(rect.width,rect.height)*2;if(!size)return;
    const ripple=document.createElement('span');ripple.className='liquid-ripple';ripple.style.width=ripple.style.height=size+'px';ripple.style.left=(ev.clientX-rect.left-size/2)+'px';ripple.style.top=(ev.clientY-rect.top-size/2)+'px';el.appendChild(ripple);setTimeout(()=>ripple.remove(),580);
  });
  // Only render after integration has initialized; never display unchecked sample personal data.
  setTimeout(()=>{if(ready)return;document.body.replaceChildren();const message=document.createElement('p');message.className='font-body text-body-md p-6 text-light-on-surface';message.setAttribute('role','alert');message.textContent='Fitvyn could not load this screen. Your saved data is safe.';document.body.append(message);let button=document.createElement('button');button.className='liquid-btn-primary rounded-full px-6 py-3 m-6 bg-forest-charcoal text-off-white';button.textContent='Go back';button.addEventListener('click',back);document.body.append(button);reveal();},10000);
})();
