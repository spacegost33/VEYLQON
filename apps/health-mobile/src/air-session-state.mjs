// Shared UI lifecycle rules: a collapsed session may still own speech or a request.
export function wakeReady({minimized,busy,listening,speaking,settings,dialog,pending=false}) {
  return !pending&&!busy&&!listening&&!speaking&&!settings&&!dialog;
}
export function wakeTranscript(handoff) {
  const text=typeof handoff==='object'&&handoff!==null&&typeof handoff.transcript==='string'?handoff.transcript:'';
  return text.trim().slice(0,1200);
}
export function automaticMic(activation,transcript){
  return Number.isSafeInteger(activation)&&activation>0&&!transcript;
}
// Speech services may return -1 for unavailable confidence. Do not invent a score.
// A close alternative or low measured confidence requires explicit confirmation for actions.
export function uncertainVoice(results) {
  if(!Array.isArray(results)||!results.length)return false;
  const confidence=r=>typeof r?.confidence==='number'&&r.confidence>=0&&r.confidence<=1?r.confidence:null;
  const normalized=t=>String(t||'').toLowerCase().replace(/[\p{P}\p{Z}]+/gu,' ').trim();
  const top=results[0],score=confidence(top);
  if(score===null)return false;
  if(score<0.65)return true;
  return results.slice(1,3).some(r=>{const alt=confidence(r);return alt!==null&&score-alt<=0.10&&normalized(top.transcript)!==normalized(r.transcript)});
}
