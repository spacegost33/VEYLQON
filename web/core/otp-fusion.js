import {el} from './ui.js';
const clean=value=>String(value??'').replace(/\D/g,'').slice(0,6);
const reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
function styleOnce(){
 if(!document.head.querySelector('link[data-otp-fusion]')){
  document.head.append(el('link',{rel:'stylesheet',href:'/otp-fusion.css','data-otp-fusion':'true'}));
 }
}
export function otpFusion(label='Six-digit verification code'){
 styleOnce();
 const input=el('input',{type:'text',inputmode:'numeric',autocomplete:'one-time-code',maxlength:12,pattern:'[0-9]{6}',autocapitalize:'off',spellcheck:'false','aria-label':label,class:'otp-entry'});
 const cells=Array.from({length:6},()=>el('span',{class:'otp-cell','aria-hidden':'true'}));
 const done=el('span',{class:'otp-done','aria-hidden':'true'},'✓  Verified');
 const status=el('span',{class:'otp-status',role:'status','aria-live':'polite'});
 const strip=el('div',{class:'otp-strip'},el('div',{class:'otp-cells','aria-hidden':'true'},...cells),input,done);
 const node=el('label',{class:'field otp-fusion','data-state':'idle'},el('span',{},label),strip,status);
 let state='idle';
 function paint(){
  const v=clean(input.value);if(input.value!==v)input.value=v;
  const cursor=Math.max(0,Math.min(5,input.selectionStart??v.length));
  cells.forEach((cell,i)=>{cell.textContent=state==='verified'?'':v[i]??'·';cell.classList.toggle('filled',i<v.length);cell.classList.toggle('active',state==='idle'&&document.activeElement===input&&i===cursor);});
 }
 function setState(next,text){
  state=next;node.dataset.state=next;status.textContent=text;input.readOnly=next==='pending'||next==='verified';
  input.setAttribute('aria-invalid',next==='error'?'true':'false');
  if(next==='verified'){input.value='';input.blur();}
  paint();
 }
 input.addEventListener('input',()=>{if(state==='error')setState('idle','');paint();});
 for(const event of ['focus','blur','keyup','click','select'])input.addEventListener(event,paint);
 input.addEventListener('paste',e=>{
  if(input.readOnly||!e.clipboardData)return;
  const raw=e.clipboardData.getData('text');if(!raw)return;
  e.preventDefault();const cleanPaste=clean(raw);const from=input.selectionStart??input.value.length,to=input.selectionEnd??from;
  // A complete OTP in clipboard replaces any partial entry.
  input.value=cleanPaste.length===6?cleanPaste:clean(input.value.slice(0,from)+cleanPaste+input.value.slice(to));
  const at=Math.min(input.value.length,from+cleanPaste.length);input.setSelectionRange(at,at);
  setState('idle','');input.dispatchEvent(new Event('input',{bubbles:true}));
 });
 paint();
 return {node,input,begin(){setState('pending','Checking code…');},fail(){setState('error','Not verified. Check the message below and try again.');},reset(){input.value='';setState('idle','');},async verified(response){
  // A recovery-code request itself also returns ok; only call this method with
  // the actual successful verification/reset endpoint response.
  if(response?.ok!==true)throw Error('Code verification was not confirmed by the server.');
  setState('verified','Code verified successfully.');
  if(!reduced())await new Promise(resolve=>setTimeout(resolve,340));
 }};
}
