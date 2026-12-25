// Shared deterministic arithmetic for AIR's phone and bounded model tool loop.
// This parser has no eval, Function, shell, network or user-defined names.
const MAX=1e15;
const numeric=n=>{if(!Number.isFinite(n)||Math.abs(n)>MAX)throw Error('Arithmetic result outside the supported range');return n};
export function calculate(expression){
 if(typeof expression!=='string'||expression.length>160)throw Error('Enter a short arithmetic expression');
 const src=expression.normalize('NFKC').replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').replace(/\s/g,'');
 if(!src||!/^[0-9.+*/%()^-]+$/.test(src))throw Error('Use numbers and arithmetic operators only');
 let i=0,depth=0,operations=0;
 const op=()=>{if(++operations>80)throw Error('Too many operations')};
 const peek=()=>src[i];
 const nested=fn=>{if(++depth>20)throw Error('Expression is too deeply nested');try{return fn()}finally{depth--}};
 function primary(){
  if(peek()==='('){i++;const n=nested(sum);if(src[i++]!==')')throw Error('Missing closing parenthesis');return n}
  const match=/^(?:\d+(?:\.\d*)?|\.\d+)/.exec(src.slice(i));
  if(!match)throw Error('Expected number');i+=match[0].length;return numeric(Number(match[0]));
 }
 function power(){let v=primary();if(peek()==='^'){op();i++;const exp=nested(unary);if(Math.abs(exp)>100)throw Error('Exponent outside the supported range');v=numeric(v**exp)}return v}
 function unary(){if(peek()==='+'||peek()==='-'){op();const sign=src[i++];return numeric((sign==='-'?-1:1)*nested(unary))}return power()}
 function product(){let v=unary();while(peek()&&'*/%'.includes(peek())){op();const x=src[i++],r=unary();if((x==='/'||x==='%')&&r===0)throw Error('Cannot divide by zero');v=numeric(x==='*'?v*r:x==='/'?v/r:v%r)}return v}
 function sum(){let v=product();while(peek()&&'+-'.includes(peek())){op();const x=src[i++],r=product();v=numeric(x==='+'?v+r:v-r)}return v}
 const result=sum();if(i!==src.length)throw Error('Invalid arithmetic expression');return Number(result.toPrecision(14));
}
const units=Object.freeze({
 m:['distance',1],km:['distance',1000],cm:['distance',.01],mm:['distance',.001],mi:['distance',1609.344],ft:['distance',.3048],in:['distance',.0254],
 g:['mass',1],kg:['mass',1000],lb:['mass',453.59237],oz:['mass',28.349523125],
 s:['time',1],min:['time',60],h:['time',3600],day:['time',86400],
 ml:['volume',1],l:['volume',1000]
});
const aliases=Object.freeze({kilometers:'km',kilometres:'km',kilometer:'km',kilometre:'km',meters:'m',metres:'m',meter:'m',metre:'m',miles:'mi',mile:'mi',feet:'ft',foot:'ft',inches:'in',inch:'in',centimeters:'cm',centimetres:'cm',millimeters:'mm',millimetres:'mm',kilograms:'kg',kilogram:'kg',grams:'g',gram:'g',pounds:'lb',pound:'lb',ounces:'oz',ounce:'oz',seconds:'s',second:'s',minutes:'min',minute:'min',hours:'h',hour:'h',days:'day',liters:'l',litres:'l',liter:'l',litre:'l',milliliters:'ml',millilitres:'ml'});
const unit=x=>typeof x==='string'?(Object.hasOwn(aliases,x.toLowerCase())?aliases[x.toLowerCase()]:x.toLowerCase()):'';
export function convert(value,from,to){
 const a=unit(from),b=unit(to);
 if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>MAX||!Object.hasOwn(units,a)||!Object.hasOwn(units,b)||units[a][0]!==units[b][0])throw Error('Choose compatible units in distance, mass, time or volume');
 return {value:Number(numeric(value*units[a][1]/units[b][1]).toPrecision(14)),unit:b};
}
export function localAgentTool(text){
 if(typeof text!=='string'||text.length>1200)return null;
 const v=text.trim().replace(/[?!.]+$/,'').replace(/^\s*(?:(?:hey|hi|hello)\s+air[, :]+)?(?:please\s+)?/i,'');
 const calc=v.match(/^(?:calculate|compute|solve|what is|what's|गणना करो|ಲೆಕ್ಕ ಮಾಡಿ)\s+(.+)$/iu);
 // Only a complete arithmetic phrase may normalize spoken number words.
 const words={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
 const spoken=calc?.[1]?.trim().toLowerCase().match(/^([a-z]+(?:[ -][a-z]+)?|\d+)\s+(times|plus|minus|divided by|multiplied by)\s+([a-z]+(?:[ -][a-z]+)?|\d+)$/);
 function numberWord(v){if(/^\d+$/.test(v))return Number(v);const parts=v.split(/[ -]/);if(parts.length===1&&Object.hasOwn(words,v))return words[v];if(parts.length===2&&Object.hasOwn(words,parts[0])&&Object.hasOwn(words,parts[1])&&words[parts[0]]>=20&&words[parts[0]]%10===0&&words[parts[1]]>0&&words[parts[1]]<10)return words[parts[0]]+words[parts[1]];return NaN}
 if(spoken){const a=numberWord(spoken[1]),b=numberWord(spoken[3]),op=({times:'*',plus:'+',minus:'-', 'divided by':'/', 'multiplied by':'*'})[spoken[2]];if(Number.isFinite(a)&&Number.isFinite(b)){try{return {kind:'calculation',reply:String(calculate(a+op+b))}}catch(error){return {kind:'calculation',reply:error.message}}}}
 const expr=(calc?.[1]||v).trim().replace(/\btimes\b/gi,'*').replace(/\bplus\b/gi,'+').replace(/\bminus\b/gi,'-').replace(/\bdivided by\b/gi,'/');
 if(/^[\d\s.+*/%()^×÷−-]+$/u.test(expr)&&/[+*/%()^×÷−-]/.test(expr)){try{return {kind:'calculation',reply:String(calculate(expr))}}catch(error){return {kind:'calculation',reply:error.message}}}
 const c=v.match(/^(?:convert\s+|how many\s+)?(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in)\s+([a-z]+)$/i);
 if(c&&Object.hasOwn(units,unit(c[2]))&&Object.hasOwn(units,unit(c[3]))){try{const result=convert(Number(c[1]),c[2],c[3]);return {kind:'conversion',reply:result.value+' '+result.unit}}catch(error){return {kind:'conversion',reply:error.message}}}
 return null;
}
export function runAgentTool(name,args){
 if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Invalid tool arguments');
 if(name==='calculate'&&Object.keys(args).length===1&&Object.hasOwn(args,'expression'))return {value:calculate(args.expression)};
 if(name==='convert'&&Object.keys(args).length===3&&['value','from','to'].every(k=>Object.hasOwn(args,k)))return convert(args.value,args.from,args.to);
 throw Error('Unsupported agent tool');
}
export function wantsAgent(text){
 const v=String(text||'').trim();
 return /^(?:agent\s*:\s*|(?:use|ask|run)\s+(?:the\s+)?(?:air\s+)?agent\b|(?:write|generate|create|build|debug|review|explain|fix|refactor|implement)\b.{0,150}\b(?:code|script|program|function|algorithm|app|website|python|javascript|typescript|java|html|css|sql|rust|c\+\+|kotlin)\b|(?:plan|compare|analyze|analyse|solve)\b.{0,100}\b(?:step.by.step|problem|options|approach|costs|budget)\b|ಕೋಡ್(?:\s|$)|कोड(?:\s|$))/iu.test(v);
}
const languageExtensions=Object.freeze({python:'py',javascript:'js',typescript:'ts',html:'html',css:'css',java:'java',kotlin:'kt',c:'c',cpp:'cpp',rust:'rs',sql:'sql',json:'json',markdown:'md',text:'txt',go:'go',shell:'sh'});
export function validArtifact(a){
 if(a===null||a===undefined)return null;
 if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).length!==3||
  !['filename','language','content'].every(k=>Object.hasOwn(a,k))||!Object.hasOwn(languageExtensions,a.language)||
  typeof a.filename!=='string'||!(/^[A-Za-z0-9][A-Za-z0-9_-]{0,64}\.[a-z]{1,10}$/.test(a.filename))||!a.filename.endsWith('.'+languageExtensions[a.language])||
  typeof a.content!=='string'||!a.content.trim()||a.content.length>4800||/[\u0000\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(a.content))throw Error('Invalid code artifact');
 return {filename:a.filename,language:a.language,content:a.content};
}
export function lifeTaskCommand(text){
 if(typeof text!=='string'||text.length>1200||/[\u0000-\u001f\u007f]/u.test(text))return null;
 const v=text.trim().replace(/^(?:hey|hi|hello)\s+air[, :]+/i,'').replace(/^please\s+/i,'');
 if(/^(?:show|list|read|what are)\s+(?:me\s+)?(?:my\s+)?(?:veylqon\s+)?(?:life\s+os|livtide|veyday)\s+(?:pending\s+)?tasks[?.!]?$/i.test(v))return {kind:'list'};
 const m=v.match(/^(?:add|create|make)\s+(?:a\s+)?(?:veylqon\s+)?(?:life\s+os|livtide|veyday)\s+task\s+(?:titled|called|named|:)\s+(.+)$/i);
 if(m){const title=m[1].trim();return title.length<=180?{kind:'create',title}:{kind:'clarify',reply:'Use a task title of 180 characters or fewer.'}}
 return null;
}
