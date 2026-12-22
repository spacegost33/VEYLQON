// Mineral: quiet, warm ivory and forest in light mode; graphite and sage at night.
// Semantic aliases retain the existing interaction/success distinction.
const themes={
  light:{bg:'#F5F1E9',card:'#FFFDF7',nav:'#F8F5EE',surface:'#E8E7DE',selected:'#DCE5D7',line:'#858C80',subtleLine:'#CFCFC2',text:'#252C25',muted:'#566154',cyan:'#355B43',green:'#426846',track:'#D8D9CF',onAccent:'#FFFFFF',errorBg:'#FBE7E1',errorText:'#923D35',warningText:'#8B4C28',shadow:'#323B30'},
  dark:{bg:'#20251F',card:'#2B322B',nav:'#262D26',surface:'#343D34',selected:'#405345',line:'#71816F',subtleLine:'#4A5849',text:'#F2F1E8',muted:'#BCC8B8',cyan:'#AAC8B0',green:'#BAD39F',track:'#465445',onAccent:'#17231A',errorBg:'#4B302B',errorText:'#FFC0B1',warningText:'#FFD0A9',shadow:'#161D18'}
};
export function resolveMode(preference,system){return preference==='Light'?'light':preference==='Dark'?'dark':system==='light'?'light':'dark'}
export function palette(mode){const t=themes[mode==='dark'?'dark':'light'];return {...t,lime:t.cyan,blue:t.cyan}}
let currentMode='light';
export function setMineralMode(mode){currentMode=mode==='dark'?'dark':'light'}
export function mineralTheme(){return palette(currentMode)}
export function mineralMode(){return currentMode}
// Convert legacy design colors by *semantic role*. Never inspect user data.
// Runtime resolution lets existing themed screens follow the saved preference.
export function mineralPaint(value,role='color'){
 const p=mineralTheme(),v=String(value).toLowerCase();
 if(!/^#[0-9a-f]{3,8}$/.test(v))return value;
 let hex=v.slice(1);
 if(hex.length===3||hex.length===4)hex=[...hex].map(c=>c+c).join('');
 if(hex.length!==6&&hex.length!==8)return value;
 const rgb=hex.slice(0,6),alpha=hex.length===8?hex.slice(6):'',r=parseInt(rgb.slice(0,2),16),g=parseInt(rgb.slice(2,4),16),b=parseInt(rgb.slice(4,6),16),max=Math.max(r,g,b),min=Math.min(r,g,b);
 const red=r-g>=25&&r-b>=10, amber=r>160&&g>60&&r>g*1.08&&g>b*1.18;
 const highAccent=max-min>90&&!red&&!amber;
 const nearBlack=max<30, nearWhite=min>225;
 if(alpha&&nearBlack&&parseInt(alpha,16)<224)return value; // scrim over imagery
 let c;
 if(role==='ink')c=p.onAccent;
 else if(role==='bg')c=p.bg;
 else if(role==='text')c=p.text;
 else if(role==='muted')c=p.muted;
 else if(role==='accent')c=p.cyan;
 else if(role==='success')c=p.green;
 else if(role==='shadow')c=p.shadow;
 else if(role==='border')c=red?p.errorText:highAccent?p.cyan:p.line;
 else if(role==='background')c=red?p.errorBg:highAccent?p.cyan:nearBlack?p.bg:nearWhite?p.card:max<70?p.surface:max<110?p.selected:p.card;
 else if(role==='route')c=p.cyan;
 else if(red)c=p.errorText;
 else if(amber)c=p.warningText;
 else if(highAccent)c=p.cyan;
 else if(nearWhite)c=p.text;
 else if(nearBlack)c=p.onAccent;
 else if(min>100)c=p.muted;
 else c=p.cyan;
 return c+alpha;
}
// Lazy module-level style objects are cached per appearance, avoiding stale colors
// on theme changes while keeping native layout and handler references intact.
export function mineralObject(factory){
 let mode,cache;
 const value=()=>{if(mode!==currentMode){mode=currentMode;cache=factory()}return cache};
 return value;
}
