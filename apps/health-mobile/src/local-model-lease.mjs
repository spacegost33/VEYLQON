// One lease across Offline Coach and AIR. The native runtime is RAM-intensive.
let active=null;
export const verifiedModelPacks=new Set();
export function localModelBusy(){return !!active;}
export function acquireLocalModel(job){if(active)return false;active=job;return true;}
export function releaseLocalModel(job){if(active===job)active=null;}
