'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cheerio=require('cheerio'),JSON5=require('json5'),postcss=require('postcss'),tailwind=require('tailwindcss');
const input=path.resolve(process.argv[2]||'optimized'), repo=path.resolve(process.argv[3]||'../..'), wires=path.resolve(process.argv[4]||'wiring');
const output=path.join(repo,'apps/health-mobile/src/stitch-generated'), web=path.join(repo,'web/fitvyn-admin'), toolRoot=__dirname;
const source=fs.readdirSync(input).filter(p=>fs.existsSync(path.join(input,p,'code.html')));
function idOf(p){const m=p.match(/^(admin_)?(\d+)\._/);if(!m)throw Error('Unrecognized screen '+p);return Number(m[2])+(m[1]?200:0)}
function read(p){return fs.readFileSync(p,'utf8')}
function write(p,value){fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,value)}
const rows=source.map(p=>({folder:p,id:idOf(p),html:read(path.join(input,p,'code.html'))})).sort((a,b)=>a.id-b.id);
if(rows.length!==136||rows.filter(r=>r.id<200).some((r,i)=>r.id!==i+1)||rows.filter(r=>r.id>=200).some((r,i)=>r.id!==201+i))throw Error('Expected 118 customer and 18 admin screens');
const configText=rows[0].html.match(/globalThis\.tailwind\.config\s*=\s*(\{[\s\S]*?\n\});/)[1];
const config=JSON5.parse(configText);
const baseRuntime=read(path.join(toolRoot,'runtime.js'));
const runtime=read(path.join(toolRoot,'motion.js'))+'\n'+baseRuntime;
const wiring={};
for(const k of ['core','advanced','admin']){const p=path.join(wires,k+'.js');wiring[k]=fs.existsSync(p)?read(p):'';if(!wiring[k]&&!process.env.FV_PARTIAL)throw Error('Missing wiring '+k)}
const classes=new Set(),assetMap=Object.create(null);
function dedupe(html){return html.replace(/data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+/g,v=>{const key=crypto.createHash('sha256').update(v).digest('hex');assetMap[key]=v;return '__FV_ASSET_'+key+'__'})}
const commonLiquid=cheerio.load(rows.find(x=>x.id===11).html)('style').toArray().map(e=>cheerio.load(e).root().text()).find(s=>s.includes('Fitvyn Liquid 3D Motion'))||'';
if(!commonLiquid.includes('liquid-ripple'))throw Error('Original liquid CSS missing');
const fonts=[
 ['Red Hat Display','red-hat-display',100,900],
 ['Commissioner','commissioner',100,900],
 ['Spline Sans Mono','spline-sans-mono',300,700]
].map(([family,file,min,max])=>({family,filename:file+'.woff2',min,max,data:fs.readFileSync(path.join(toolRoot,'node_modules/@fontsource-variable',file,'files',file+'-latin-wght-normal.woff2'))}));
fonts.push({family:'Material Symbols Outlined',filename:'material-symbols-outlined.woff2',min:100,max:700,data:fs.readFileSync(path.join(toolRoot,'material-subset-v2.woff2'))});
function fontCss(isWeb){
 return fonts.map(f=>'@font-face{font-family:'+JSON.stringify(f.family)+';font-style:normal;font-weight:'+f.min+' '+f.max+';font-display:block;src:url("'+(isWeb?'/fitvyn-admin/fonts/'+f.filename:'data:font/woff2;base64,'+f.data.toString('base64'))+'") format("woff2");}').join('\n')+'\n.material-symbols-outlined{font-family:"Material Symbols Outlined";font-weight:400;font-style:normal;font-size:24px;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;word-wrap:normal;direction:ltr;font-feature-settings:"rlig","liga";-webkit-font-smoothing:antialiased;}';
}
function sanitized(row){
 const $=cheerio.load(row.id<200?dedupe(row.html):row.html,{xml:false});
 $('script,iframe,object,embed,base,link,meta[http-equiv]').remove();
 $('*').each((_,el)=>{
  const attribs=el.attribs||{};
  for(const key of Object.keys(attribs)){
   const val=attribs[key];
   if(/^on/i.test(key)){if(key==='onclick'){$(el).attr('data-fv-original-click',val).attr('data-fv-onclick',val)}else $(el).attr('data-fv-'+key,val);$(el).removeAttr(key);}
   if(key==='href'&&el.tagName==='a'){$(el).attr('data-fv-href',val).attr('href','#');$(el).removeAttr('target');}
   if(key==='src'&&!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(val)&&!/^__FV_ASSET_[a-f0-9]{64}__$/.test(val))$(el).removeAttr(key);
   if(/^(srcdoc|formaction|action|srcset|ping|download)$/i.test(key))$(el).removeAttr(key);
   if(key==='xlink:href'&&!/^#[a-zA-Z0-9_-]+$/.test(val))$(el).removeAttr(key);
  }
  // Stitch stores viewport-dependent classes in a metadata attribute after snapshotting.
  const vh=$(el).attr('data-stitch-vh');
  if(vh){
   let c=$(el).attr('class')||'';
   for(const pair of vh.split(';')){const [from,to]=pair.split('===');if(from&&to&&/^[a-zA-Z0-9_:\[\]./%-]+$/.test(to))c=c.split(/\s+/).map(x=>x===from?to:x).join(' ')}
   $(el).attr('class',c);
  }
  for(const v of ($(el).attr('class')||'').split(/\s+/))if(v)classes.add(v);
 });
 // Do not surface prototype fake identities in autofill or autofill-sensitive fields.
 $('input[type=email],input[type=password],input[autocomplete=one-time-code],input[aria-label*="MFA"]').removeAttr('value');
 $('head').prepend('<meta name="fitvyn-screen" content="'+row.id+'">');
 $('body').attr('style',(($('body').attr('style')||'')+';visibility:hidden;').replace(/^;/,''));
 if(!$('style').toArray().some(el=>$(el).text().includes('Fitvyn Liquid 3D Motion'))) $('head').append('<style>'+commonLiquid+'</style>');
 $('head').prepend('<!--FV-COMMON-STYLE-->');
 $('body').append('<!--FV-RUNTIME-->');
 return $.html();
}
for(const r of rows)r.template=sanitized(r);
const sharedCssBase='@tailwind base; @tailwind components; @tailwind utilities;';
const safeList=['hidden','block','flex','grid','p-6','m-6','px-6','py-3','px-5','text-label-md','text-body-md','fixed','bottom-24','left-1/2','-translate-x-1/2','rounded-full','bg-forest-charcoal','text-off-white','text-light-on-surface','z-50','shadow-lg'];
config.content=[{raw:Array.from(classes).join(' '),extension:'html'},...Object.values(wiring).map(raw=>({raw,extension:'js'})),{raw:runtime,extension:'js'}];config.safelist=safeList;config.plugins=[require('@tailwindcss/forms'),require('@tailwindcss/container-queries')];
const ancillary='\n[hidden]{display:none!important}html,body{margin:0;min-height:100%;max-width:100%;overscroll-behavior-y:contain}button:disabled,[aria-disabled=true]{cursor:not-allowed;opacity:.58}html.fv-loading body{visibility:hidden} @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}';
function jsStr(t){return JSON.stringify(t).replace(/<\//g,'<\\/').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')}
function escapeScript(t){return t.replace(/<\/script/gi,'<\\/script')}
(async()=>{
 const tw=(await postcss([tailwind(config)]).process(sharedCssBase,{from:undefined})).css;
 const common=tw+ancillary;
 fs.mkdirSync(output,{recursive:true});fs.mkdirSync(web,{recursive:true});
 write(path.join(output,'common.js'),'// Generated from the user-provided Stitch export.\nexport const css='+jsStr(fontCss(false)+common)+';\nexport const runtime='+jsStr(runtime)+';\nexport const core='+jsStr(wiring.core)+';\nexport const advanced='+jsStr(wiring.advanced)+';\n');
 const map=[];
 for(const r of rows.filter(x=>x.id<200)){
  const fname='screen-'+String(r.id).padStart(3,'0')+'.js';
  write(path.join(output,fname),'// Original Stitch HTML, sanitized and packed with its visual assets.\nexport default '+jsStr(r.template)+';\n');
  map.push('Object.defineProperty(screens,'+r.id+',{get(){return assemble(require("./'+fname+'").default,'+(r.id<=55?'core':'advanced')+','+r.id+');},enumerable:true});');
 }
 write(path.join(output,'assets.js'),'// Deduplicated losslessly optimized Stitch images.\nexport default '+jsStr(assetMap)+';\n');
 write(path.join(output,'screens.js'),'import assets from "./assets";\nimport {css,runtime,core,advanced} from "./common";\nimport {geographicScreen} from "../fitvyn-map-policy.mjs";\nconst screens=Object.create(null);\nconst esc=v=>v.replace(/<\\/script/gi,"<\\\\/script");\nfunction assemble(html,wire,id){const map=geographicScreen(id)?require("./map"):null;return html.replace(/__FV_ASSET_([a-f0-9]{64})__/g,(_,k)=>assets[k]||"").replace("<!--FV-COMMON-STYLE-->",()=>"<style>"+css+(map?"\\n"+map.mapCss:"")+"</style>").replace("<!--FV-RUNTIME-->",()=>"<script>"+esc(runtime)+"</script>"+(map?"<script>"+esc(map.mapVendor)+"</script><script>"+esc(map.mapWire)+"</script>":"")+"<script>"+esc(wire)+"</script>")}\n'+map.join('\n')+'\nexport default screens;\n');
 for(const font of fonts)write(path.join(web,'fonts',font.filename),font.data);
 write(path.join(web,'stitch.css'),fontCss(true)+common);
 write(path.join(web,'runtime.js'),baseRuntime);
 write(path.join(web,'admin.js'),wiring.admin);
 for(const r of rows.filter(x=>x.id>=200)){
  let html=r.template.replace('<!--FV-COMMON-STYLE-->','<link rel="stylesheet" href="/fitvyn-admin/stitch.css">').replace('<!--FV-RUNTIME-->','<script src="/fitvyn-admin/runtime.js"></script><script src="/fitvyn-admin/admin.js"></script>');
  write(path.join(web,String(r.id),'index.html'),html.split('\n').map(l=>l.trimEnd()).join('\n'));
 }
 write(path.join(web,'index.html'),'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VEYLQON Admin</title></head><body><a href="/fitvyn-admin/201/index.html">Open VEYLQON Admin</a></body></html>');
 const manifest=JSON.parse(read(path.join(input,'source-manifest.json')));
 const actual=rows.map(r=>({...manifest.find(i=>i.folder===r.folder),screen:r.id,role:r.id>=200?'admin':'consumer',sanitized_sha256:crypto.createHash('sha256').update(r.template).digest('hex')}));
 write(path.join(repo,'docs/FITVYN-STITCH-SOURCE-MANIFEST.json'),JSON.stringify(actual,null,2)+'\n');
 const licDir=path.join(repo,'docs/Fitvyn-Stitch-font-licenses');
 for(const name of ['red-hat-display','commissioner','spline-sans-mono']){let p=path.join(toolRoot,'node_modules/@fontsource-variable',name,'LICENSE');if(fs.existsSync(p))write(path.join(licDir,name+'.txt'),fs.readFileSync(p))}
 write(path.join(licDir,'material-symbols.txt'),fs.readFileSync(path.join(toolRoot,'node_modules/material-symbols/LICENSE')));
 console.log('Generated',rows.length,'screens; shared Tailwind CSS',tw.length,'bytes; no external JS/font references.');
})().catch(e=>{console.error(e);process.exitCode=1});
