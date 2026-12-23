import {blocksExplicitAirAction} from './air-intent-guard.js';
// Device commands are exact, allowlisted intents. Coach output never enters this router.
const commands = [
    [/^(?:open|show)(?: me)? (?:the |my )?(?:map|maps)$|^ಮ್ಯಾಪ್ ತೋರಿಸು$|^मैप खोलो$/u,'health.map.open'],
    [/^(?:open|show)(?: me)? (?:my |the )?(?:history|activity history|workout history)$|^ನನ್ನ ಹಿಸ್ಟರಿ ತೋರಿಸು$|^मेरी हिस्ट्री दिखाओ$/u,'health.history.open'],
    [/^(?:open|show)(?: me)? (?:the |my )?(?:feed|social feed)$|^ಫೀಡ್ ತೋರಿಸು$|^फीड खोलो$/u,'health.feed.open'],
    [/^(?:open|show)(?: me)? (?:my |the )?(?:progress|today's progress)$|^ನನ್ನ ಪ್ರಗತಿ ತೋರಿಸು$|^मेरी प्रगति दिखाओ$/u,'health.progress.open'],
    [/^(?:open|show)(?: me)? (?:my |the )?messages$|^ಮೆಸೇಜ್ ತೋರಿಸು$|^मैसेज खोलो$/u,'health.messages.open'],
    [/^(?:open|show)(?: me)? (?:my |the )?profile$|^ಪ್ರೊಫೈಲ್ ತೋರಿಸು$|^प्रोफाइल खोलो$/u,'health.profile.open'],
    [/^(?:finish|stop|end)(?: (?:my|the))? (?:run|running|recording)$|^ಓಟ ನಿಲ್ಲಿಸು$|^दौड़ रोक दो$/u,'health.run.finish'],
    [/^(?:plan|organize)(?: my| the)? (?:day|today)$|^ನನ್ನ ದಿನವನ್ನು ಯೋಜಿಸು$|^मेरा दिन प्लान करो$/u,'life.plan.open'],
    [/^(?:start|begin) (?:tracking|recording) (?:my |a |the )?(?:run|running|jog|jogging)(?: activity)?$|^record (?:my |the |a )?(?:jog|jogging)(?: activity)?$/,'health.run.start'],
    [/^(?:ನನ್ನ )?ಓಟ(?:ವನ್ನು)? (?:ರೆಕಾರ್ಡ್ ಮಾಡು|ದಾಖಲಿಸು|ಪ್ರಾರಂಭಿಸು)$|^(?:ನನ್ನ )?ರನ್(?: ಅನ್ನು)? (?:ರೆಕಾರ್ಡ್ ಮಾಡು|ಸ್ಟಾರ್ಟ್ ಮಾಡು)$|^(?:मेरी )?दौड़(?: को)? (?:रिकॉर्ड करो|शुरू करो)$|^(?:मेरा )?रन (?:रिकॉर्ड करो|शुरू करो)$|^(?:nanna )?run (?:record madu|start madu)$|^(?:mera )?run (?:record karo|start karo)$/u,'health.run.start'],
    [/^(?:start|record)(?: (?:my|a|the))? (?:run|running|running activity)$|^start recording(?: (?:my|a|the))? (?:run|running|running activity)$/, 'health.run.start'],
    [/^pause(?: (?:my|the))? (?:run|running|workout|recording)$|^pause$/, 'health.run.pause'],
    [/^resume(?: (?:my|the))? (?:run|running|workout|recording)$|^resume$/, 'health.run.resume'],
    [/^(?:open|talk to|ask)(?: (?:my|the|air))? coach$/, 'health.coach.open']
];

export function airIntent(transcript) {
    if (typeof transcript !== 'string' || transcript.length > 120) return null;
    const text = transcript.toLowerCase().trim().replace(/[.!?,]+$/,'').replace(/\s+/g,' ')
        .replace(/^(?:hey|hello|okay|ok) (?:air|ayr|a i r)[,! ]+/, '').replace(/^please /,'').replace(/ please$/,'');
    if(blocksExplicitAirAction(text))return null;
    return commands.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

export const airScopes = Object.freeze({
    'health.run.start': 'health.recordWorkout',
    'health.run.pause': 'health.recordWorkout',
    'health.run.resume': 'health.recordWorkout',
    'health.run.finish': 'health.recordWorkout',
    'health.map.open': null,
    'health.history.open': null,
    'health.feed.open': null,
    'health.progress.open': null,
    'health.messages.open': null,
    'health.profile.open': null,
    'health.coach.open': null,
    'life.plan.open': null,
    'life.capture': null
});

export async function invokeAir(id, {account, grants, handlers}) {
    if (!account) throw Error('Sign in to use AIR.');
    if (!Object.hasOwn(airScopes,id) || !Object.hasOwn(handlers,id) || typeof handlers[id] !== 'function')
        throw Error('This AIR action is not available.');
    const scope = airScopes[id];
    if (scope && !grants.has(scope)) throw Error('Allow AIR to control workouts for this session first.');
    return handlers[id]();
}

// Shared by tests and the native adapter. Never replace a pending workout or
// announce recording success before the recorder reports a running draft.
export async function controlAirRun(action, {read, start, stop, showTrack}) {
    const previous = read();
    if (previous?.type && previous.type !== 'Run') throw Error('A different workout is open. Finish it before using AIR to control a run.');
    if (previous?.submitted || previous?.finished || previous?.limit) throw Error('Review the existing workout before starting or resuming.');
    if (action === 'pause') {
        if (!previous?.runningSince) throw Error('There’s no active run to pause.');
        await stop();
        if (read()?.runningSince) throw Error('The run is still recording. Use the on-screen Pause button.');
        showTrack();
        return 'Run paused.';
    }
    if (action !== 'start' && action !== 'resume') throw Error('Unsupported workout action.');
    if (previous?.runningSince) {
        showTrack();
        return 'Your run is already recording.';
    }
    if (action === 'resume' && !previous) throw Error('There’s no paused run to resume.');
    if (action === 'start' && previous) throw Error('There’s a paused run. Say resume my run, or finish it first.');
    await start();
    const current = read();
    if (current?.type !== 'Run' || !current.runningSince) throw Error('The run did not start. Check GPS and location permissions.');
    showTrack();
    return (action === 'resume' ? 'Run resumed.' : 'Run recording started.') +
        (current.lastFix ? '' : ' Waiting for a GPS fix.');
}
