// One visual source of truth for the React floating companion. The closed
// shell never implies wake detection is enabled; the adjacent status does.
export function lumenPhase({minimized=false,listening=false,busy=false,speaking=false,greeting=false,waking=false,dialog=false}={}) {
  return greeting||speaking?'speaking':listening?'listening':busy||dialog?'thinking':waking||!minimized?'ready':'rest';
}
export function lumenTarget(phase){return phase==='rest'?0:6}
export function lumenFrame(openFrame,phase,talking=false){
  const frame=Math.max(0,Math.min(6,Math.round(openFrame)));
  return frame!==6?frame:phase==='speaking'&&talking?7:phase==='thinking'?8:6;
}
export const lumenGreeting=language=>({kn:'ನಾನು ಇಲ್ಲಿದ್ದೇನೆ.',hi:'मैं यहाँ हूँ।',en:"I'm here."})[language]||"I'm here.";
