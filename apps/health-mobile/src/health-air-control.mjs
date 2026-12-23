import {airScopes,invokeAir} from './air-core.mjs';
import {airSports} from './health-air-activity.mjs';
export const healthAirScopes=Object.freeze({...airScopes,
 'health.activity.start':'health.recordOtherActivity',
 'health.activity.pause':'health.recordOtherActivity',
 'health.activity.resume':'health.recordOtherActivity',
 'health.activity.finish':'health.recordOtherActivity'
});
export async function invokeHealthAir(id,{account,grants,handlers,sport}){
 if(!id.startsWith('health.activity.'))return invokeAir(id,{account,grants,handlers});
 if(!account)throw Error('Sign in to use AIR.');
 if(!Object.hasOwn(healthAirScopes,id)||!Object.hasOwn(handlers,id)||typeof handlers[id]!=='function')throw Error('This AIR action is unavailable.');
 if(!grants.has('health.recordOtherActivity'))throw Error('Allow AIR to control the activity first.');
 if(!airSports.includes(sport)||sport==='Run')throw Error('Choose a supported activity first.');
 return handlers[id](sport);
}
export async function controlAirWorkout(action, sport, {read, start, stop, showTrack}) {
    if(!airSports.includes(sport))throw Error('Choose a supported activity first.');
    const label=sport.toLowerCase(),previous=read();
    if(previous?.type&&previous.type!==sport)throw Error('A different workout is open. Finish it before controlling your '+label+'.');
    if(previous?.submitted||previous?.finished||previous?.limit)throw Error('Review the existing workout before starting or resuming.');
    if(action==='pause'){
        if(!previous?.runningSince)throw Error('There’s no active '+label+' to pause.');
        await stop();
        if(read()?.runningSince)throw Error('The '+label+' is still recording. Use the on-screen Pause button.');
        showTrack();
        return sport+' paused.';
    }
    if(action!=='start'&&action!=='resume')throw Error('Unsupported workout action.');
    if(previous?.runningSince){showTrack();return 'Your '+label+' is already recording.'}
    if(action==='resume'&&!previous)throw Error('There’s no paused '+label+' to resume.');
    if(action==='start'&&previous)throw Error('There’s a paused '+label+'. Say resume my '+label+', or finish it first.');
    await start();
    const current=read();
    if(current?.type!==sport||!current.runningSince)throw Error('The '+label+' did not start. Check GPS and location permissions.');
    showTrack();
    return sport+(action==='resume'?' resumed.':' recording started.')+(current.lastFix?'':' Waiting for a GPS fix.');
}
