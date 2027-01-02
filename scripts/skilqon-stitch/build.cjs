'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ch=require('cheerio'),JSON5=require('json5'),postcss=require('postcss'),tailwind=require('tailwindcss');
const input=path.resolve(process.argv[2]||'../../skilqon-input/export/stitch_skilqon_responsive_learning_app'),repo=path.resolve(process.argv[3]||'.'),out=path.join(repo,'web/mentorslate');
const write=(p,s)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s)};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const rows=fs.readdirSync(input).filter(d=>/^[lta]\d{3}/.test(d)&&fs.existsSync(path.join(input,d,'code.html'))).map(folder=>({folder,id:folder.slice(0,4).toUpperCase(),html:fs.readFileSync(path.join(input,folder,'code.html'),'utf8')})).sort((a,b)=>a.id.localeCompare(b.id));
for(const [r,n] of [['L',112],['T',84],['A',48]]){const group=rows.filter(x=>x.id[0]===r);if(group.length!==n||group.some((x,i)=>x.id!==r+String(i+1).padStart(3,'0')))throw Error('Missing or duplicate '+r+' screens');}
const ids=new Set(rows.map(x=>x.id));
const textconfig=rows[0].html.match(/globalThis\.tailwind\.config\s*=\s*(\{[\s\S]*?\n\});/)[1],config=JSON5.parse(textconfig);
for(const row of rows){if(row.html.match(/globalThis\.tailwind\.config\s*=\s*(\{[\s\S]*?\n\});/)?.[1]!==textconfig)throw Error('Design token drift '+row.id);}
const fonts=[['Space Grotesk','space-grotesk',300,700],['Plus Jakarta Sans','plus-jakarta-sans',200,800],['JetBrains Mono','jetbrains-mono',100,800]];
let fontCSS='';
for(const [family,f,min,max] of fonts){const base=path.join(__dirname,'node_modules/@fontsource-variable',f),filename=f+'.woff2';write(path.join(out,'fonts',filename),fs.readFileSync(path.join(base,'files',f+'-latin-wght-normal.woff2')));fontCSS+='@font-face{font-family:'+JSON.stringify(family)+';font-style:normal;font-weight:'+min+' '+max+';font-display:swap;src:url("/mentorslate/fonts/'+filename+'") format("woff2");}';if(fs.existsSync(path.join(base,'LICENSE')))write(path.join(repo,'docs/Skilqon-font-licenses',f+'.txt'),fs.readFileSync(path.join(base,'LICENSE')))}
const mat=path.join(__dirname,'node_modules/material-symbols');
write(path.join(out,'fonts/material-symbols-outlined.woff2'),fs.readFileSync(path.join(mat,'material-symbols-outlined.woff2')));write(path.join(repo,'docs/Skilqon-font-licenses/material-symbols.txt'),fs.readFileSync(path.join(mat,'LICENSE')));
fontCSS+='@font-face{font-family:"Material Symbols Outlined";font-style:normal;font-weight:100 700;font-display:block;src:url("/mentorslate/fonts/material-symbols-outlined.woff2") format("woff2")}';
const classes=new Set(),manifest=[];
const normalize=s=>String(s??'').replace(/\s+/g,' ').trim();
for(const row of rows){
 const $=ch.load(row.html);const rawTitle=$('title').text().replace(/\bSkilqon\b/g,'MentorSlate');const actions=[];
 $('script,iframe,object,embed,base,link,meta[http-equiv]').remove();
 $('*').each((_,el)=>{
   const e=$(el),at=el.attribs||{}; const original=at.onclick||null;const href=at.href||null;
   if(el.name==='a'||el.name==='button'||el.name==='input'||el.name==='select'||el.name==='textarea'||el.name==='form'){
      const key=row.id+'-'+String(actions.length+1).padStart(3,'0');
      let label=normalize(at['aria-label']||at.placeholder||at.name||e.clone().find('.material-symbols-outlined,[aria-hidden=true]').remove().end().text()).replace(/\bSkilqon\b/g,'MentorSlate');
      if(!label&&at.id)label=at.id;
      let route=href&&/^#[LTA]\d{3}$/i.test(href)?href.slice(1).toUpperCase():null;
      if(route&&(!ids.has(route)||route[0]!==row.id[0]))throw Error('Invalid/cross-role route '+row.id+' '+route);
      actions.push({id:key,tag:el.name,type:at.type||null,label,route,original,field:at.id||at.name||null});
      e.attr('data-sq-control',key);if(route)e.attr('href','/mentorslate/s/'+route+'.html').attr('data-sq-route',route);
      else if(el.name==='a')e.removeAttr('href');
      if(original)e.attr('data-sq-action',original);
   }
   for(const k of Object.keys(at)){
      const v=at[k];if(/^on/i.test(k)||/^(srcdoc|formaction|action|srcset|ping|download|target)$/i.test(k))e.removeAttr(k);
      if(k==='src'&&!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(v))e.removeAttr(k);
      if((k==='href'&&el.name!=='a'||k==='xlink:href')&&!/^#[a-zA-Z0-9_-]+$/.test(v))e.removeAttr(k);
      if(k==='style'&&/url\s*\(\s*['"]?(?:https?:|javascript:)/i.test(v))throw Error('External CSS source '+row.id);
   }
   const vh=e.attr('data-stitch-vh');
   if(vh){let c=e.attr('class')||'';for(const pair of vh.split(';')){const [from,to]=pair.split('===');if(from&&to&&/^[a-zA-Z0-9_:\[\]./%-]+$/.test(to))c=c.split(/\s+/).map(s=>s===from?to:s).join(' ')}e.attr('class',c);}
   for(const c of (e.attr('class')||'').split(/\s+/))if(c)classes.add(c);
 });
 // No sample login credentials, OTP, names or textarea values in actual forms.
 $('input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=hidden])').removeAttr('value');
 $('textarea').text('');
 $('form').attr('novalidate','');
 $('html').attr('data-sq-screen',row.id);
 $('head').prepend('<meta name="sq-screen" content="'+row.id+'"><link rel="stylesheet" href="/mentorslate/stitch.css"><script defer src="/mentorslate/runtime.js"></script>');
 $('body').attr('data-sq-role',row.id[0]).attr('data-sq-pending','true');
 const html=require('./mentorslate-branding.cjs').brandHtml($.html(),row.id);write(path.join(out,'s',row.id+'.html'),html);
 manifest.push({id:row.id,folder:row.folder,title:rawTitle,sourceSha256:sha(row.html),sanitizedSha256:sha(html),actions});
}
config.content=[{raw:[...classes].join(' '),extension:'html'}];config.plugins=[require('@tailwindcss/forms'),require('@tailwindcss/container-queries')];
(async()=>{const css=(await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from:undefined})).css;
write(path.join(out,'stitch.css'),fontCSS+require('./mentorslate-branding.cjs').brandCss(css)+'\n[hidden]{display:none!important}html,body{margin:0;min-height:100%;max-width:100%}button:disabled,[aria-disabled=true]{opacity:.55;cursor:not-allowed}body[data-sq-pending=true]{visibility:hidden} [data-sq-status]{visibility:visible} @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important}}');
write(path.join(repo,'docs/SKILQON-STITCH-MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
write(path.join(out,'manifest.json'),JSON.stringify(manifest.map(({id,title})=>({id,title}))));
write(path.join(repo,'docs/SKILQON-STITCH-CONTROLS.json'),JSON.stringify(manifest.flatMap(m=>m.actions.map(a=>({screen:m.id,...a}))),null,2)+'\n');
console.log('Compiled',manifest.length,'screens',manifest.reduce((n,m)=>n+m.actions.length,0),'controls /',css.length,'bytes common CSS')
})().catch(e=>{console.error(e);process.exitCode=1});
