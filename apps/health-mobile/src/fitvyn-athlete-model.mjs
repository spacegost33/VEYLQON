// Decorative, original articulated gait rig. No movement is measured or inferred here.
// Angles are shoulder/hip-relative degrees; limbs pivot independently around knees/elbows.
const phase=[0,.125,.25,.375,.5,.625,.75,.875,1];
const walk={duration:1340,lean:3,bob:[0,-.008,-.017,-.008,0,-.008,-.017,-.008,0],hip:[-27,-17,-5,18,25,10,-15,-30,-27],knee:[7,10,5,13,37,44,24,10,7],shoulder:[20,12,-2,-15,-22,-11,5,21,20],elbow:[-12,-18,-22,-20,-13,-15,-18,-12,-12]};
const run={duration:760,lean:11,bob:[0,-.034,-.055,-.025,0,-.034,-.055,-.025,0],hip:[-45,-29,4,37,53,19,-18,-38,-45],knee:[18,23,36,68,105,94,55,21,18],shoulder:[37,24,-6,-43,-43,-19,14,42,37],elbow:[-72,-78,-91,-95,-88,-78,-75,-72,-72]};
const hike={...walk,duration:1580,lean:6,bob:walk.bob.map(v=>v*.75)};
const mirror=values=>Array.from({length:9},(_,i)=>values[(i+4)%8]);
export function athleteRig(sport){
 const s=String(sport||'').toLowerCase();
 const g=s==='run'||s.includes('trail run')?run:s==='walk'?walk:s==='hike'?hike:null;
 return g?{phase,...g,farHip:mirror(g.hip),farKnee:mirror(g.knee),farShoulder:mirror(g.shoulder),farElbow:mirror(g.elbow)}:null;
}
export function athleteMotionMode({sport,active=false,celebration=false,reduceMotion=true,foreground=false,visible=true}){
 if(!visible||!foreground||reduceMotion!==false)return celebration?'celebration-static':'rest';
 if(celebration)return 'celebration';
 return active&&athleteRig(sport)?'gait':'rest';
}
export const celebrationRig={phase:[0,.22,.45,.72,1],bob:[0,-.05,-.11,-.035,0],nearShoulder:[-9,-40,-148,-154,-138],farShoulder:[8,38,144,153,138],nearElbow:[-7,-25,-8,-10,-5],farElbow:[-7,-15,-8,-10,-5],hip:[0,-8,-14,3,0],knee:[4,12,28,10,4],lean:[0,-6,4,0,0]};
export function athleteSize(value){return Number.isFinite(value)?Math.max(36,Math.min(220,value)):112}
