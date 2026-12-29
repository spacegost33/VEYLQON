/* VEYLQON Fitvyn: trusted integration runtime for exported Stitch screens. */
(function () {
  'use strict';
  const root=document.documentElement, native=!!window.ReactNativeWebView;
  const meta=Number(document.querySelector('meta[name="fitvyn-screen"]')?.content);
  const boot=window.__FV_BOOT||{};
  const screen=Number(boot.screen)||meta;
  const admin=screen>=201;
  const allowed=n=>Number.isInteger(n)&&(admin?n>=201&&n<=218:n>=1&&n<=118);
  let params=boot.params||{}, theme=boot.theme==='dark'?'dark':'light', ready=false, seq=0, navigated=false;
  const pending=new Map(), state=Object.assign(Object.create(null),boot.state||{});
  const safeStateKey=k=>typeof k==='string'&&/^[a-z][a-z0-9_.-]{0,45}$/i.test(k)&&!/pass|token|otp|secret|credential|cookie|authorization|session/i.test(k);
  if(!native){
    try { const p=JSON.parse(sessionStorage.getItem('fv.admin.next')||'null'); if(p&&p.screen===screen){params=p.params||{};sessionStorage.removeItem('fv.admin.next');} theme=localStorage.getItem('fv.admin.theme')==='dark'?'dark':'light'; }catch{}
  }
  function transmit(kind,fields={}){
    if(!native)return Promise.reject(Error('Device action unavailable in this browser.'));
    const id='fv-'+Date.now().toString(36)+'-'+(++seq);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Request timed out; check the result before trying again.'));},60000);
      pending.set(id,{resolve,reject,timer});
      try{window.ReactNativeWebView.postMessage(JSON.stringify({id,kind,...fields}));}catch(err){clearTimeout(timer);pending.delete(id);reject(err)}
    });
  }
  window.__fitvynReceive=function (msg){
    if(!msg||typeof msg.id!=='string')return;
    const p=pending.get(msg.id);if(!p)return;pending.delete(msg.id);clearTimeout(p.timer);
    if(msg.ok)p.resolve(msg.data);else p.reject(Object.assign(Error(typeof msg.error==='string'?msg.error:msg.error?.message||'Request failed.'),{status:Number(msg.status)||Number(msg.error?.status)||undefined}));
  };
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
    const next=mode==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):mode;
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches||state.reducedMotion===true;
    const wave=document.createElement('div');wave.className='fitvyn-theme-wave '+(next==='dark'?'to-dark':'to-light');
    const b=event?.target?.closest?.('button')?.getBoundingClientRect();wave.style.setProperty('--wave-x',(event?.clientX||b?.x+b?.width/2||innerWidth/2)+'px');wave.style.setProperty('--wave-y',(event?.clientY||b?.y+b?.height/2||32)+'px');
    if(!reduce&&next!==theme){document.body.appendChild(wave);root.classList.add('theme-transitioning');requestAnimationFrame(()=>wave.classList.add('is-expanding'));await new Promise(r=>setTimeout(r,240));}
    applyTheme(next);
    if(native)transmit('native',{action:'theme.set',payload:{theme:mode}}).catch(toast);else try{localStorage.setItem('fv.admin.theme',next)}catch{}
    setTimeout(()=>{wave.classList.add('is-fading');setTimeout(()=>{wave.remove();root.classList.remove('theme-transitioning')},300)},280);
    return next;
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
  function reveal(){ready=true;document.body.style.visibility='visible';root.classList.remove('fv-loading');}
  window.FV={screen,params,user:boot.user||null,api,native:nativeAction,go,back,toast,on,text,q,qa,state:store,setTheme,ready:reveal,get theme(){return theme},isNative:native};
  applyTheme(theme);
  // Retain original button/field styling but disable example interactions unless wired.
  document.querySelectorAll('input[type=password],input[type=email],input[autocomplete=one-time-code],input[aria-label*="MFA"]').forEach(el=>{el.removeAttribute('value');el.value='';});
  window.addEventListener('click',ev=>{
    if(navigated||ev.defaultPrevented)return;
    const el=ev.target?.closest?.('button,a,[role=button],[role=tab],[data-toast],[data-fv-onclick]');
    if(!el||el.closest('[data-fv-bound=true]')||el.disabled||el.type==='submit')return;
    if(el.matches('a'))ev.preventDefault();
    if(el.hasAttribute('data-theme-toggle')){setTheme(theme==='dark'?'light':'dark',ev);return;}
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
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||state.reducedMotion===true)return;
    const el=ev.target?.closest?.('button,.liquid-card,[role=tab]');if(!el||el.disabled)return;
    const rect=el.getBoundingClientRect(),size=Math.max(rect.width,rect.height)*2;if(!size)return;
    const ripple=document.createElement('span');ripple.className='liquid-ripple';ripple.style.width=ripple.style.height=size+'px';ripple.style.left=(ev.clientX-rect.left-size/2)+'px';ripple.style.top=(ev.clientY-rect.top-size/2)+'px';el.appendChild(ripple);setTimeout(()=>ripple.remove(),580);
  });
  // Only render after integration has initialized; never display unchecked sample personal data.
  setTimeout(()=>{if(ready)return;document.body.replaceChildren();const message=document.createElement('p');message.className='font-body text-body-md p-6 text-light-on-surface';message.setAttribute('role','alert');message.textContent='Fitvyn could not load this screen. Your saved data is safe.';document.body.append(message);let button=document.createElement('button');button.className='liquid-btn-primary rounded-full px-6 py-3 m-6 bg-forest-charcoal text-off-white';button.textContent='Go back';button.addEventListener('click',back);document.body.append(button);reveal();},10000);
})();
