import test from 'node:test';
import assert from 'node:assert/strict';
import {palette,resolveMode,setMineralMode,mineralPaint,mineralObject,mineralTheme} from '../src/theme.mjs';
const luminance=h=>{const rgb=h.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
for(const mode of ['light','dark'])test(mode+' Mineral text and actions meet WCAG contrast targets',()=>{
 const p=palette(mode);assert.notEqual(p.cyan,p.green);
 for(const surface of [p.bg,p.card,p.nav,p.surface,p.selected])for(const ink of [p.text,p.muted,p.cyan,p.green])assert.ok(contrast(surface,ink)>=4.5,ink+' on '+surface+' '+contrast(surface,ink));
 for(const fill of [p.cyan,p.green])assert.ok(contrast(fill,p.onAccent)>=4.5);
 assert.ok(contrast(p.errorBg,p.errorText)>=4.5);
 assert.ok(contrast(p.card,p.line)>=3);
});
test('system follows Android while explicit choices override',()=>{assert.equal(resolveMode('System','light'),'light');assert.equal(resolveMode('System','dark'),'dark');assert.equal(resolveMode('Dark','light'),'dark');assert.equal(resolveMode('Light','dark'),'light')});
test('module style factories respond to stored appearance without retaining stale colors',()=>{
 const style=mineralObject(()=>({bg:mineralTheme().bg,ink:mineralPaint('#000','ink')}));
 setMineralMode('light');const a=style();assert.equal(a.bg,palette('light').bg);assert.equal(style(),a);
 setMineralMode('dark');const b=style();assert.equal(b.bg,palette('dark').bg);assert.notEqual(a,b);assert.equal(b.ink,palette('dark').onAccent);
 setMineralMode('light');
});
