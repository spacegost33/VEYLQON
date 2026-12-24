import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const native=read('native/AirWake.kt'), overlay=read('native/AirWakeOverlay.kt'), scope=read('native/AirConversationWindow.kt');
test('idle detector stays armed independently from HUD visibility',()=>{
 assert.match(scope,/fun showHud\(phase:String\):Boolean=phase in setOf\("release","greeting","command","followup","reply","handoff"\)/);
 assert.match(native,/if\(valid\(\)&&overlayEnabled\(\)&&!WakeSession\.visible&&AirConversationWindow\.showHud\(WakeSession\.phase\)\)bubble\.show\(statusLabel,WakeSession\.phase\) else bubble\.hide\(\)/);
 const loop=native.slice(native.indexOf('private fun listen(mode:String'),native.indexOf('override fun onTaskRemoved'));
 assert.match(loop,/while\(running\.get\(\)&&!paused\.get\(\)&&!tapRequested\.get\(\)/);
 assert.doesNotMatch(loop,/while\([^\n]*bubble\.visible/);
 assert.match(loop,/setStatus\("release","AIR · waking up"\)\s*revealThenCommand\(seq\)/);
 assert.match(native,/bubble\.visible\(\)\|\|attempt>=16\)\{commandTurn\(\);return\}/);
 assert.match(native,/if\(!hearingAllowed\(\)\)\{fallback\(null,"Open AIR to continue"\);return\}/);
});
test('dismissal clears handoff and re-arms rather than disabling consent',()=>{
 const dismiss=native.slice(native.indexOf('private fun dismissHud()'),native.indexOf('private fun bubbleTap()'));
 assert.match(dismiss,/WakeSession\.clearIfCurrent/);
 assert.match(dismiss,/resumeAfterCommand\(150L\)/);
 assert.doesNotMatch(dismiss,/turnOff\(|save\(/);
 assert.match(native,/AirWakeOverlay\(this,\{bubbleTap\(\)\},\{dismissHud\(\)\}\)/);
 assert.match(overlay,/Put AIR to sleep; wake remains enabled/);
 assert.match(native,/addAction\(android.R.drawable.ic_menu_close_clear_cancel,"Turn off",stopIntent\(\)\)/);
});
test('nine separate transparent Halo sprites used by mobile and native builds',()=>{
 const app=read('src/Silk.js'), plugin=read('with-air-wake.js'), inspect=read('scripts/inspect-air-apk.py');
 for(let i=0;i<9;i++){
  const name='halo_'+String(i).padStart(2,'0')+'.png';
  const png=fs.readFileSync(new URL('../assets/halo/'+name,import.meta.url));
  assert.equal(png.readUInt32BE(16),320);
  assert.equal(png.readUInt32BE(20),320);
  assert.equal(png[25],6); // RGBA PNG
  assert.match(app,new RegExp(name));
 }
 assert.match(plugin,/assets\/air-halo/); assert.match(inspect,/assets\/air-halo\/halo_/);
 assert.match(overlay,/PixelFormat.TRANSLUCENT/);
 assert.match(overlay,/onRmsChanged\(rmsdB:Float\)\{if\(recognizer===speech\)onLevel\(rmsdB\)\}/);
 assert.match(overlay,/ValueAnimator\.areAnimatorsEnabled\(\)/);
});
test('AIR Halo uses crimson and graphite, not the previous mint/teal palette',()=>{
 const generator=read('scripts/generate-halo.py');
 assert.match(generator,/CRIMSON = \(255, 46, 66, 255\)/);
 assert.match(generator,/DARK_RED = \(196, 30, 49, 255\)/);
 assert.doesNotMatch(generator,/^MINT\s*=|^TEAL\s*=/m);
 assert.match(overlay,/Color\.rgb\(203,77,89\)/);
});
