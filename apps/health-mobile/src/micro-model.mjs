export const HOLD_MS=1200;
export function progressFraction(value,target=100){return Number.isFinite(+value)&&Number.isFinite(+target)&&+target>0?Math.max(0,Math.min(1,+value/+target)):0}
export function passwordChecks(value,confirmation){return [['12–128 characters',value.length>=12&&value.length<=128],...(confirmation===undefined?[]:[['Passwords match',!!value&&value===confirmation]])]}
export function edgeOffset(offset,content,viewport,delta){if(content<=viewport)return 0;const edge=offset<=1&&delta>0||offset>=content-viewport-1&&delta<0;return edge?Math.sign(delta)*Math.min(22,Math.abs(delta)*.18):0}
