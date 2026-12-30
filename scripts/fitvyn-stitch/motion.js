/* Fitvyn Pulse: original progressive motion for the bundled Stitch consumer UI.
 * No networking, external assets, timers for made-up progress, or shared user data. */
(function(){
'use strict';
const D=document,R=D.documentElement;
const STYLE=`
:root{--fp-surface:#F9FAF5;--fp-ink:#202820;--fp-muted:#53665B;--fp-accent:#476553;--fp-sage:#AACBB5;--fp-border:#D0DBCF}
:root.dark{--fp-surface:#161E1A;--fp-ink:#F5F6F1;--fp-muted:#AACBB5;--fp-accent:#AACBB5;--fp-sage:#476553;--fp-border:#3E5147}
.fp-wait{visibility:visible!important;position:fixed;inset:0;z-index:2147483600;display:grid;place-content:center;justify-items:center;gap:14px;background:var(--fp-surface);color:var(--fp-ink);text-align:center;font:600 13px/1.5 Commissioner,system-ui,sans-serif;pointer-events:none}
.fp-wait-name{font-family:'Red Hat Display',system-ui,sans-serif;font-size:20px;font-weight:800;letter-spacing:-.03em}
.fp-wait-label{opacity:.84;color:var(--fp-muted)}
.fp-orbit{display:block;position:relative;width:54px;height:54px;border:3px solid var(--fp-border);border-top-color:var(--fp-accent);border-radius:50%;box-shadow:inset 0 0 8px var(--fp-border);animation:fp-orbit .98s linear infinite;contain:layout paint}
.fp-orbit::before{content:'';display:block;position:absolute;left:19px;top:-5px;width:9px;height:9px;border-radius:50%;background:var(--fp-accent);box-shadow:0 0 9px var(--fp-accent)}
.fp-wait[aria-hidden=true]{display:none!important}
@keyframes fp-orbit{to{transform:rotate(360deg)}}
.fp-action-indicator{position:absolute;right:5px;top:5px;width:16px;height:16px;border-radius:50%;display:grid;place-items:center;pointer-events:none;background:var(--fp-surface);color:var(--fp-ink);z-index:2;box-shadow:0 1px 3px #0003}
.fp-action-indicator[data-kind=pending]::after{content:'';width:10px;height:10px;border:1.5px solid var(--fp-border);border-top-color:var(--fp-accent);border-radius:50%;animation:fp-orbit .8s linear infinite}
.fp-action-indicator[data-kind=confirmed]::after{content:'';width:7px;height:4px;border-left:1.7px solid var(--fp-accent);border-bottom:1.7px solid var(--fp-accent);transform:rotate(-45deg) translateY(-1px);animation:fp-check .24s ease-out both}
@keyframes fp-check{0%{opacity:0;scale:.65}70%{opacity:1;scale:1.16}100%{opacity:1;scale:1}}
.fp-pressed{scale:.975;transition:scale 120ms cubic-bezier(.2,.75,.25,1)!important}
.fp-motion-marker{position:absolute;inset:0;z-index:0;pointer-events:none;contain:layout paint;display:grid;place-items:center;overflow:hidden;background:radial-gradient(ellipse at 48% 10%,#C7D9C5 0%,#789D88 50%,#365746 100%)}
:root.dark .fp-motion-marker,.fp-motion-marker[data-mode=celebrate]{background:radial-gradient(ellipse at 48% 14%,#547B66 0%,#2D4B39 53%,#13291E 100%)}
.fp-art-shadow{position:absolute;width:64%;height:12%;left:18%;top:83%;background:#11271C88;border-radius:50%;filter:blur(4px);transform:rotateX(61deg)}
.fp-art-scene{position:absolute;left:50%;top:50%;width:75%;height:91%;max-width:156px;max-height:192px;transform:translate(-50%,-50%);perspective:500px;transform-style:preserve-3d}
.fp-art-figure{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateY(-22deg) rotateZ(7deg);animation:fp-bob 850ms ease-in-out 4}
.fp-art-figure i{position:absolute;display:block;box-sizing:border-box;transform-style:preserve-3d}
.fp-body{left:38%;top:28%;width:26%;height:27%;border-radius:15px 15px 9px 9px;background:linear-gradient(115deg,#D9E8CB 0%,#AACBB5 37%,#6A907A 78%,#426653 100%);box-shadow:inset 2px 0 4px #DCEBD866,0 1px 2px #18392C8A;transform:translateZ(5px);z-index:3}
.fp-hip{left:39%;top:51%;width:24%;height:10%;border-radius:8px;background:linear-gradient(100deg,#41564A,#273D30 80%,#14281B);z-index:2}
.fp-head{left:40%;top:10%;width:23%;height:20%;border-radius:49% 48% 44% 43%;background:radial-gradient(circle at 37% 28%,#F5E6CA,#C0A988 75%,#8D7758);box-shadow:inset -2px -2px 4px #523F4244;transform:translateZ(8px);z-index:4}
.fp-head::before{content:'';position:absolute;top:-1%;left:-2%;width:101%;height:40%;border-radius:50% 50% 25% 20%;background:linear-gradient(120deg,#314337,#16271B)}
.fp-head::after{content:'';position:absolute;top:49%;right:21%;width:7%;height:7%;border-radius:50%;background:#263C30}
.fp-neck{left:47%;top:26%;width:11%;height:8%;border-radius:5px;background:#BFA486;z-index:3}
.fp-joint{left:0;top:0;transform-origin:50% 12%;border-radius:99px;background:linear-gradient(90deg,#D6E5CD,#86AA91 45%,#466C56 92%);box-shadow:inset 1px 0 1px #E6F4DC33;will-change:transform}
.fp-arm{width:10%;height:19%;top:30%;left:61%;z-index:4;animation:fp-arm 850ms ease-in-out 4;transform:rotateZ(-24deg)}
.fp-arm-far{left:33%;z-index:1;transform:translateZ(-8px) rotateZ(25deg);animation:fp-arm-far 850ms ease-in-out 4;filter:brightness(.74)}
.fp-fore{top:78%;left:4%;width:92%;height:95%;background:linear-gradient(110deg,#EADABD,#BC9C7E 77%,#8D785B);transform:rotateZ(-62deg);animation:fp-elbow 850ms ease-in-out 4}
.fp-leg{width:14%;height:20%;top:56%;left:51%;background:linear-gradient(120deg,#5B7263,#263A2F 68%,#18291F);z-index:3;transform:rotateZ(21deg);animation:fp-leg 850ms ease-in-out 4}
.fp-leg-far{left:39%;z-index:0;transform:translateZ(-8px) rotateZ(-21deg);animation:fp-leg-far 850ms ease-in-out 4;filter:brightness(.72)}
.fp-shin{top:81%;left:7%;width:82%;height:104%;background:linear-gradient(110deg,#52685C,#2D4937 76%,#193224);animation:fp-knee 850ms ease-in-out 4;transform:rotateZ(22deg)}
.fp-shoe{top:83%;left:0%;width:165%;height:34%;border-radius:5px 13px 8px 4px;background:linear-gradient(180deg,#C8DEBD 0%,#769B79 73%,#F4F8EB 75%,#F4F8EB 92%,#4A6652 94%);box-shadow:0 1px 2px #12231B88}
.fp-motion-marker[data-sport=walk] .fp-art-figure,.fp-motion-marker[data-sport=walk] .fp-joint{animation-duration:1350ms}
.fp-motion-marker[data-sport=walk] .fp-art-figure{transform:rotateY(-22deg) rotateZ(2deg)}
.fp-motion-marker[data-sport=walk] .fp-arm{animation-name:fp-walk-arm}
.fp-motion-marker[data-sport=walk] .fp-arm-far{animation-name:fp-walk-arm-far}
.fp-motion-marker[data-sport=walk] .fp-leg{animation-name:fp-walk-leg}
.fp-motion-marker[data-sport=walk] .fp-leg-far{animation-name:fp-walk-leg-far}
.fp-motion-marker[data-mode=celebrate] .fp-art-figure{animation:fp-celebrate 880ms cubic-bezier(.2,.75,.25,1) 1 both;transform:rotateY(-10deg)}
.fp-motion-marker[data-mode=celebrate] .fp-arm{animation:fp-celebrate-near 880ms ease 1 both}
.fp-motion-marker[data-mode=celebrate] .fp-arm-far{animation:fp-celebrate-far 880ms ease 1 both}
.fp-motion-marker[data-mode=celebrate] .fp-leg,.fp-motion-marker[data-mode=celebrate] .fp-leg-far,.fp-motion-marker[data-mode=celebrate] .fp-shin{animation:none;transform:rotateZ(1deg)}
.fp-motion-marker[data-mode=celebrate] .fp-fore{animation:none;transform:rotateZ(-8deg)}
@keyframes fp-bob{50%{transform:translateY(-4%) rotateY(-22deg) rotateZ(7deg)}}
@keyframes fp-arm{0%,100%{transform:rotateZ(38deg)}50%{transform:rotateZ(-45deg)}}
@keyframes fp-arm-far{0%,100%{transform:translateZ(-5px) rotateZ(-45deg)}50%{transform:translateZ(-5px) rotateZ(38deg)}}
@keyframes fp-elbow{0%,100%{transform:rotateZ(-90deg)}50%{transform:rotateZ(-65deg)}}
@keyframes fp-leg{0%,100%{transform:rotateZ(-39deg)}50%{transform:rotateZ(47deg)}}
@keyframes fp-leg-far{0%,100%{transform:translateZ(-7px) rotateZ(47deg)}50%{transform:translateZ(-7px) rotateZ(-39deg)}}
@keyframes fp-knee{0%,100%{transform:rotateZ(14deg)}50%{transform:rotateZ(78deg)}}
@keyframes fp-walk-arm{0%,100%{transform:rotateZ(18deg)}50%{transform:rotateZ(-20deg)}}
@keyframes fp-walk-arm-far{0%,100%{transform:rotateZ(-20deg)}50%{transform:rotateZ(18deg)}}
@keyframes fp-walk-leg{0%,100%{transform:rotateZ(-24deg)}50%{transform:rotateZ(24deg)}}
@keyframes fp-walk-leg-far{0%,100%{transform:rotateZ(24deg)}50%{transform:rotateZ(-24deg)}}
@keyframes fp-celebrate{0%{transform:translateY(4%) rotateY(-22deg)}40%{transform:translateY(-8%) rotateY(-10deg) rotateZ(-2deg)}100%{transform:rotateY(-10deg)}}
@keyframes fp-celebrate-near{from{transform:rotateZ(15deg)}to{transform:rotateZ(-143deg)}}
@keyframes fp-celebrate-far{from{transform:rotateZ(-15deg)}to{transform:rotateZ(143deg)}}
.fp-art-host{position:relative!important}
.fp-art-original{opacity:0!important}
html.fp-motion-paused .fp-orbit,html.fp-motion-paused .fp-action-indicator::after,html.fp-motion-paused .fp-art-figure,html.fp-motion-paused .fp-joint{animation-play-state:paused!important}
html.reduce-motion .fp-pressed,html.fp-motion-reduced .fp-pressed{scale:1!important}
html.reduce-motion *,html.reduce-motion *::before,html.reduce-motion *::after,html.fp-motion-reduced *,html.fp-motion-reduced *::before,html.fp-motion-reduced *::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}
.fp-art-host.liquid-float-3d{animation:none!important;transform:none!important}
html.reduce-motion .fp-orbit,html.fp-motion-reduced .fp-orbit,html.reduce-motion .fp-action-indicator::after,html.fp-motion-reduced .fp-action-indicator::after{animation:none!important}
html.reduce-motion .fp-motion-marker,html.fp-motion-reduced .fp-motion-marker{display:none!important}
html.reduce-motion .fp-art-original,html.fp-motion-reduced .fp-art-original{opacity:1!important}
@media(prefers-reduced-motion:reduce){.fp-pressed{scale:1!important}.fp-motion-marker{display:none!important}.fp-art-original{opacity:1!important}.fp-orbit,.fp-action-indicator::after{animation:none!important}}
html.fp-theme-reveal::view-transition-old(root),html.fp-theme-reveal::view-transition-new(root){animation:none;mix-blend-mode:normal;display:block}
html.fp-theme-reveal::view-transition-old(root){z-index:1}
html.fp-theme-reveal::view-transition-new(root){z-index:2;clip-path:circle(0px at var(--fp-x) var(--fp-y));animation:fp-reveal 410ms cubic-bezier(.22,.8,.24,1) both}
@keyframes fp-reveal{from{clip-path:circle(0px at var(--fp-x) var(--fp-y))}to{clip-path:circle(var(--fp-radius) at var(--fp-x) var(--fp-y))}}
html.fp-theme-fallback body{animation:fp-theme-in 160ms ease-out both}
@keyframes fp-theme-in{from{opacity:.82}to{opacity:1}}
`;
const media=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
const controlOf=e=>e?.closest?.('button,a,[role="button"],[role="tab"],label');
const goodControl=e=>!!e?.isConnected&&!e.disabled&&e.getAttribute?.('aria-disabled')!=='true';
function create({screen,boot={}}={}){
  if(+screen>=200)return null; // Standalone admin/web retains its own original runtime and styling.
  const style=D.createElement('style');style.textContent=STYLE;D.head.appendChild(style);
  let accountReduced=boot.reducedMotion===true||boot.state?.reducedMotion===true;
  const refreshMotion=()=>{R.classList.toggle('fp-motion-reduced',accountReduced||!!media?.matches);R.classList.toggle('fp-motion-paused',D.visibilityState==='hidden')};
  refreshMotion();media?.addEventListener?.('change',refreshMotion);D.addEventListener('visibilitychange',refreshMotion);
  const reduced=()=>accountReduced||!!media?.matches||R.classList.contains('reduce-motion');
  let ready=false,wait=null,waitId=null,pressed=null,pressTimer=null,control=null,controlStamp=0;
  // Hidden bodies contain unverified Stitch demo content until wiring completes. This
  // independent, visually exposed child is the only visible element during first load.
  // Fast cache hits never flash a loader. No percentage, fake data, or intentional wait.
  if(+screen!==1)waitId=setTimeout(()=>{
    if(ready||!D.body||D.body.style.visibility==='visible')return;
    wait=D.createElement('div');wait.className='fp-wait';wait.setAttribute('role','status');wait.setAttribute('aria-live','polite');
    const orb=D.createElement('span');orb.className='fp-orbit';orb.setAttribute('aria-hidden','true');
    const brand=D.createElement('strong');brand.className='fp-wait-name';brand.textContent='Fitvyn';
    const label=D.createElement('span');label.className='fp-wait-label';label.textContent='Loading this screen…';wait.append(orb,brand,label);D.body.append(wait);
  },180);
  function release(){if(pressed){pressed.classList.remove('fp-pressed');pressed=null}clearTimeout(pressTimer)}
  D.addEventListener('pointerdown',e=>{const el=controlOf(e.target);if(!goodControl(el)||e.button!==0||reduced())return;release();pressed=el;el.classList.add('fp-pressed');pressTimer=setTimeout(release,450)},true);
  for(const ev of ['pointerup','pointercancel','pointerleave','dragstart'])D.addEventListener(ev,release,true);
  D.addEventListener('click',e=>{const el=controlOf(e.target);if(!goodControl(el))return;control=el;controlStamp=Date.now()},true);
  D.addEventListener('submit',e=>{const el=e.submitter||e.target?.querySelector?.('[type=submit]');if(goodControl(el)){control=el;controlStamp=Date.now()}},true);
  function markAction(kind,fields){
    // A real user-initiated mutation only. Polls, reads, state writes, geolocation
    // prompts and navigation are never treated as completed transactions.
    const isWrite=kind==='api'&&['POST','PUT','PATCH','DELETE'].includes(fields.method);
    const nativeWrite=kind==='native'&&['recorder.save','recorder.sync','recorder.start','recorder.pause','recorder.resume','recorder.finish','recorder.discard','onboarding.finish','theme.set','auth.login','auth.register'].includes(fields.action);
    if(!ready||(!isWrite&&!nativeWrite)||Date.now()-controlStamp>1200||!control?.isConnected||control.getAttribute?.('aria-disabled')==='true')return null;
    const el=control;control=null;
    if(el.dataset.fpPending==='true')return null;
    const previousBusy=el.getAttribute('aria-busy'),prevPosition=el.style.position;
    el.dataset.fpPending='true';el.setAttribute('aria-busy','true');
    let indicator=null,done=false;
    const restore=()=>{delete el.dataset.fpPending;if(previousBusy===null)el.removeAttribute('aria-busy');else el.setAttribute('aria-busy',previousBusy)};
    const timer=setTimeout(()=>{if(!el.isConnected||done)return;indicator=D.createElement('span');indicator.className='fp-action-indicator';indicator.dataset.kind='pending';indicator.setAttribute('aria-hidden','true');if(getComputedStyle(el).position==='static')el.style.position='relative';el.append(indicator)},160);
    return (ok,data)=>{done=true;clearTimeout(timer);restore();const confirmed=ok&&data&&typeof data==='object'&&!data.cancelled&&!data.pending&&!data.error&&data.ok!==false&&(data.ok===true||data.saved===true||data.updated===true||data.receipt?.sessionId||data.discarded===true||data.synced===true);
      if(confirmed&&el.isConnected){if(!indicator){indicator=D.createElement('span');indicator.className='fp-action-indicator';indicator.setAttribute('aria-hidden','true');if(getComputedStyle(el).position==='static')el.style.position='relative';el.append(indicator)}indicator.dataset.kind='confirmed';setTimeout(()=>{indicator?.remove();el.style.position=prevPosition},660)}else{indicator?.remove();el.style.position=prevPosition}
    };
  }
  function setReduced(v){if(typeof v==='boolean'){accountReduced=v;R.classList.toggle('reduce-motion',v);refreshMotion()}}
  function themeChange(next,event,apply){
    if(reduced()||D.visibilityState==='hidden'){apply();return Promise.resolve()}
    let box=controlOf(event?.target)?.getBoundingClientRect?.();
    if(!box)box=controlOf(D.activeElement)?.getBoundingClientRect?.();
    const w=window.innerWidth||1,h=window.innerHeight||1;
    const x=Math.max(0,Math.min(w,event&&Number.isFinite(event.clientX)&&event.detail!==0?event.clientX:(box?box.left+box.width/2:w/2)));
    const y=Math.max(0,Math.min(h,event&&Number.isFinite(event.clientY)&&event.detail!==0?event.clientY:(box?box.top+box.height/2:40)));
    const radius=Math.ceil(Math.hypot(Math.max(x,w-x),Math.max(y,h-y)))+4;
    if(typeof D.startViewTransition==='function'){
      let applied=false;const commit=()=>{if(!applied){applied=true;apply()}};
      R.style.setProperty('--fp-x',x+'px');R.style.setProperty('--fp-y',y+'px');R.style.setProperty('--fp-radius',radius+'px');R.classList.add('fp-theme-reveal');
      try{const transition=D.startViewTransition(commit);const finished=Promise.resolve(transition.finished).catch(()=>commit()).finally(()=>R.classList.remove('fp-theme-reveal'));return finished}catch{R.classList.remove('fp-theme-reveal');commit();return Promise.resolve()}
    }
    // Older Android WebViews get an unobstructed transition, not a fake screenshot.
    apply();R.classList.add('fp-theme-fallback');setTimeout(()=>R.classList.remove('fp-theme-fallback'),200);return Promise.resolve();
  }
  const el=(className,parent)=>{const n=D.createElement('i');n.className=className;if(parent)parent.append(n);return n};
  function renderAthlete(){
    // Reuse the exact corresponding artwork spaces in the original Stitch pages;
    // no map, metrics, controls, actual sports stats, or account content is altered.
    const saved=+screen===51&&typeof boot.params?.receipt?.sessionId==='string'&&boot.params.receipt.sessionId.length>0;
    if(+screen!==11&&!saved)return;
    const image=D.querySelector(+screen===11?'img[alt="3D athletic runner figure in mid-stride"]':'img[alt="3D runner celebrating finished run"]');if(!image||!image.parentElement)return;
    const host=image.parentElement;if(host.querySelector('.fp-motion-marker'))return;
    const sport=String(saved?boot.params.receipt?.sport:boot.state?.selectedSport||boot.params?.sport||'Run').toLowerCase();
    // Walking/hiking are deliberately slower; other sports retain the generic
    // celebration, and no motion represents measured speed or sensor data.
    const art=D.createElement('span');art.className='fp-motion-marker';art.dataset.mode=saved?'celebrate':'gait';art.dataset.sport=/walk|hike/.test(sport)?'walk':'run';art.setAttribute('aria-hidden','true');
    el('fp-art-shadow',art);const scene=el('fp-art-scene',art),fig=el('fp-art-figure',scene);
    function arm(far){const upper=el('fp-joint fp-arm'+(far?' fp-arm-far':''),fig);el('fp-joint fp-fore',upper)}
    function leg(far){const upper=el('fp-joint fp-leg'+(far?' fp-leg-far':''),fig);const lower=el('fp-joint fp-shin',upper);el('fp-shoe',lower)}
    leg(true);arm(true);el('fp-hip',fig);leg(false);el('fp-body',fig);el('fp-neck',fig);el('fp-head',fig);arm(false);
    host.classList.add('fp-art-host');image.classList.add('fp-art-original');image.insertAdjacentElement('afterend',art);
  }
  function markReady(){if(ready)return;ready=true;clearTimeout(waitId);wait?.remove();renderAthlete()}
  return {ready:markReady,markAction,setReduced,themeChange,reduced};
}
window.__fitvynPulse=Object.freeze({create});
})();
