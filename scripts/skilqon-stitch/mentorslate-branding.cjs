'use strict';
// Product presentation only. Wire identifiers, source attribution, roles and controls remain unchanged.
const icon='/mentorslate/brand/app.png';
const brandImg=(size=36)=>'<img data-mentorslate-brand="true" src="'+icon+'" width="'+size+'" height="'+size+'" alt="" aria-hidden="true" style="object-fit:contain;flex:none">';
const colors={
 '8 13 36':'8 9 11','19 28 74':'23 26 30','26 37 94':'31 35 41','14 21 56':'16 19 22','5 8 23':'5 6 7','34 48 117':'43 49 57',
 '123 147 255':'154 170 192','7 18 74':'8 9 11','22 40 128':'51 62 77','230 234 255':'229 233 239',
 '245 247 255':'233 237 240','197 204 240':'195 200 208','242 242 46':'154 170 192','10 19 66':'8 9 11',
 '126 138 194':'135 145 157','37 49 110':'51 59 69','26 36 92':'43 49 57','15 42 191':'62 78 99',
 '238 241 253':'235 238 241','246 248 255':'243 245 247','228 232 250':'226 231 236','13 18 43':'16 19 22',
 '61 69 102':'63 74 88','92 103 148':'93 106 122','212 219 245':'209 216 224','9 26 122':'35 48 65',
 '238 241 255':'235 238 241','10 27 122':'35 48 65'
};
function brandCss(css) {
 return css.replace(/rgb\((\d+ \d+ \d+)(?=\s*[/)])/g,(m,key)=>'rgb('+(colors[key]||key));
}
function brandHtml(html,id){
 let s=html.replace(/\bSkilqon\b/g,'MentorSlate').replace(/\bSKILQON\b/g,'MENTORSLATE')
 .replace(/(?<!api)\/skilqon\//g,'/mentorslate/');
 if(!s.includes('/mentorslate/brand/favicon.svg'))s=s.replace('</head>','<link rel="icon" type="image/svg+xml" href="/mentorslate/brand/favicon.svg"><link rel="manifest" href="/mentorslate/app.webmanifest"><meta name="theme-color" content="#08090B"></head>');
 // Replace only known legacy logomark geometry, not ordinary functional icons.
 s=s.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/g,v=>{
  if(!v.includes('M8 12C8 9.79086 9.79086 8 12 8H20V34'))return v;
  const w=Number(v.match(/<svg[^>]*\bwidth="(\d+)"/)?.[1]||32);return brandImg(w);
 });
 if(id==='T001')s=s.replace(/<span class="material-symbols-outlined text-display-sm" aria-hidden="true">co_present<\/span>/,brandImg(64));
 // Add approved symbol to identity anchor in role entry/navigation, without altering controls.
 if(!s.includes('data-mentorslate-brand="true"')){
  s=s.replace(/(<(?:span|p|h1|h2)\b[^>]*>)(MentorSlate(?: Workspace| Admin| Trainers| Studio)?)(<\/(?:span|p|h1|h2)>)/,(_,start,brand,end)=>start+'<span style="display:inline-flex;align-items:center;gap:8px">'+brandImg(32)+'<span>'+brand+'</span></span>'+end);
 }
 return s;
}
module.exports={brandHtml,brandCss};
