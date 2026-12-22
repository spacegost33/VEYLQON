import {nutrition,hydration,sleep,body,analytics as wellnessAnalytics,devices} from './wellness.js';
import {questPage,workoutPage,trainingPage,accountDay} from './fitness.js';
import {RepCounter} from '../../core/fitness-model.js';
import {coach} from './coach.js';
import {gpsRecorder,activityDetails,recordsPanel} from './activity.js';
import { el, box, row, card, grid, btn, h2, muted, metric, metrics, progress, today, sum, input, select, page, notice, empty, toast, table, download } from '../../core/ui.js';
import { recordList, recordEditor } from '../../core/records.js';
import { haversine, angle, questTarget } from '../../core/domain.js';
function steps(c) { const display = metric('Steps this session', '0'), status = muted('Ready'), stride = input('Approximate step length (metres)', 'number', '0.7', { min: 0.2, max: 1.5, step: '0.01' }); let active = false, count = 0, started = 0, elapsed = 0, last = 0, gravity = 9.81, above = false; function handle(e) { if (!active)
    return; const a = e.accelerationIncludingGravity; if (!a || ![a.x, a.y, a.z].every(Number.isFinite))
    return; const mag = Math.hypot(a.x, a.y, a.z); gravity = .93 * gravity + .07 * mag; const dynamic = mag - gravity; if (dynamic > 1.5 && !above && Date.now() - last > 260) {
    count++;
    last = Date.now();
    display.querySelector('strong').textContent = String(count);
    above = true;
} if (dynamic < .3)
    above = false; } function stop() { if(active)elapsed+=Date.now()-started;active = false; started=0; window.removeEventListener('devicemotion', handle); status.textContent = 'Stopped'; } c.cleanup(stop); return page('Step Tracker', 'Experimental foreground motion-sensor pedometer and manual step history.', card(display, stride.node, status, row(btn('Start counting', async () => { if (active)
    return; if (!('DeviceMotionEvent' in window))
    throw Error('Motion sensor unavailable'); if (typeof DeviceMotionEvent.requestPermission === 'function' && await DeviceMotionEvent.requestPermission() !== 'granted')
    throw Error('Motion permission not granted'); started = Date.now(); active = true; window.addEventListener('devicemotion', handle); status.textContent = 'Counting while page is open; carry phone securely'; }, 'primary'), btn('Stop', stop), btn('Save steps', async () => { stop(); const len = Number(stride.input.value); if (!count || len < .2 || len > 1.5)
    throw Error('No steps or invalid stride length'); await c.create('nh.activities', { title: 'Step tracking session', type: 'Walk', date: accountDay(c), steps: count, distance: count * len / 1000, minutes: Math.max(.01, elapsed / 60000), source: 'Sensor' }); await c.refresh(); }), btn('Manual entry', () => recordEditor(c, 'nh.activities', null, { type: 'Walk', date: accountDay(c) }))), notice('Threshold-based estimate; may count non-walking motions or miss steps. Not background tracking. Calibrate stride length for approximate distance.'))); }
function importGpx(c) { const picker = el('input', { type: 'file', accept: '.gpx,application/gpx+xml' }), type = select('Activity type', ['Run', 'Walk', 'Cycle', 'Swim', 'Hike'], 'Run'), status = muted('Choose a GPX file from your own activity export.'); return card(h2('Import GPS activity'), picker, type.node, status, btn('Import GPX', async () => { const f = picker.files[0]; if (!f || f.size > 2 * 1024 * 1024)
    throw Error('Select a GPX file under 2 MiB'); const doc = new DOMParser().parseFromString(await f.text(), 'application/xml'); if (doc.querySelector('parsererror'))
    throw Error('Invalid GPX XML'); const pts = [...doc.getElementsByTagNameNS('*', 'trkpt')].map(p => ({ segment:p.parentElement?.firstElementChild===p, lat: p.hasAttribute('lat') ? Number(p.getAttribute('lat')) : NaN, lon: p.hasAttribute('lon') ? Number(p.getAttribute('lon')) : NaN, time: Date.parse(p.getElementsByTagNameNS('*', 'time')[0]?.textContent || '') })).filter(p => Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180); if (pts.length < 2 || pts.some((p,i)=>!Number.isFinite(p.time)||i>0&&p.time<=pts[i-1].time))
    throw Error('GPX requires valid coordinates and start/end timestamps'); let distance = 0; for (let i = 1; i < pts.length; i++)
    if(!pts[i].segment)distance += haversine(pts[i - 1], pts[i]); if(pts.length>4000||JSON.stringify(pts).length>190000)throw Error('GPX route is too large; export a smaller activity'); const route=pts; await c.create('nh.activities', { title: f.name.replace(/\.gpx$/i, ''), type: type.input.value, date: new Date(pts[0].time-new Date(pts[0].time).getTimezoneOffset()*60000).toISOString().slice(0, 10), distance, minutes: (pts.at(-1).time - pts[0].time) / 60000, route: JSON.stringify(route), source: 'GPX' }); await c.refresh(); }, 'primary')); }
function motion(c) {
    const exercise = select('Exercise', ['Push-ups', 'Squats'], 'Push-ups'), video = el('video', { autoplay: true, muted: true, playsinline: true }), canvas = el('canvas'), stage = el('div', { class: 'pose-stage' }, video, canvas), status = muted('Camera inactive'), count = el('div', { class: 'timer' }, '0'), feedback = muted('Position your full body in a side view.');
    let stream = null, landmarker = null, raf = 0, reps = 0, active = false, lastVideo = -1, disposed = false, generation=0, exerciseName='Push-ups', saving=false, pendingSave=null; const counter=new RepCounter();
    function stop() { generation++; active = false; exercise.input.disabled=false; counter.invalidate(); cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; landmarker?.close(); landmarker = null; status.textContent = 'Camera stopped'; }
    c.cleanup(() => { disposed = true; stop(); });
    async function begin() { if(saving||pendingSave)throw Error('Finish saving or reset this session first'); if (active)
        return; const token=++generation; const selected=exercise.input.value; if(reps&&selected!==exerciseName)throw Error('Save or reset the previous exercise first'); exerciseName=selected; status.textContent = 'Loading local pose model…'; try {
        const { FilesetResolver, PoseLandmarker } = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/+esm');
        const fileset = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm');
        const model = await PoseLandmarker.createFromOptions(fileset, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task' }, runningMode: 'VIDEO', numPoses: 1 });
        if (disposed||token!==generation) {model.close();return;} landmarker=model;
        const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (disposed||token!==generation) {camera.getTracks().forEach(t=>t.stop());return;} stream=camera;
        video.srcObject = stream;
        await video.play();
        if(disposed||token!==generation)return;
        active = true;
        exercise.input.disabled = true;
        status.textContent = 'Tracking locally';
        counter.invalidate();
        lastVideo = -1;
        loop();
    }
    catch (e) {
        if(token!==generation)return; stop();
        status.textContent = 'Camera/model unavailable: ' + e.message;
        throw e;
    } }
    function loop() { if (!active)
        return; try {
        if (video.readyState >= 2 && video.currentTime !== lastVideo) {
            lastVideo = video.currentTime;
            const result = landmarker.detectForVideo(video, performance.now()), p = result.landmarks?.[0];
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const g = canvas.getContext('2d');
            g.clearRect(0, 0, canvas.width, canvas.height);
            if (p&&p.length>=29) {
                const side = (p[11].visibility + p[13].visibility + p[15].visibility + p[23].visibility + p[25].visibility + p[27].visibility) > (p[12].visibility + p[14].visibility + p[16].visibility + p[24].visibility + p[26].visibility + p[28].visibility) ? 0 : 1;
                const indices = [11 + side, 13 + side, 15 + side, 23 + side, 25 + side, 27 + side], l = indices.map(i => p[i]);
                if (l.every(x => x&&x.visibility > .65&&Number.isFinite(x.x)&&Number.isFinite(x.y)&&x.x>=0&&x.x<=1&&x.y>=0&&x.y<=1)) {
                    const [shoulder, elbow, wrist, hip, knee, ankle] = l.map(x => ({ x: x.x * video.videoWidth, y: x.y * video.videoHeight }));
                    const a = exercise.input.value === 'Push-ups' ? angle(shoulder, elbow, wrist) : angle(hip, knee, ankle), alignment = angle(shoulder, hip, ankle), valid = exercise.input.value === 'Squats' || alignment > 150;
                    feedback.textContent = valid ? `Joint angle ${Math.round(a)}° · keep controlled form` : 'Keep shoulders, hips and ankles aligned';
                    reps=counter.sample({angle:a,valid,time:performance.now()});count.textContent=String(reps);
                    g.strokeStyle = valid ? '#22c55e' : '#f59e0b';
                    g.lineWidth = 4;
                    for (const [i, j] of [[0, 1], [1, 2], [0, 3], [3, 4], [4, 5]]) {
                        g.beginPath();
                        g.moveTo(l[i].x * canvas.width, l[i].y * canvas.height);
                        g.lineTo(l[j].x * canvas.width, l[j].y * canvas.height);
                        g.stroke();
                    }
                }
                else {
                    counter.invalidate();
                    feedback.textContent = 'Keep all required joints visible';
                }
            }
            else {
                counter.invalidate();
                feedback.textContent = 'No pose detected';
            }
        }
    }
    catch (e) {
        stop();
        status.textContent = e.message;
        return;
    } raf = requestAnimationFrame(loop); }
    return page('VEYLQON Motion', 'On-device experimental push-up and squat repetition counting.', card(exercise.node, stage, count, feedback, status, row(btn('Start camera', begin, 'primary'), btn('Stop', () => { stop(); exercise.input.disabled = false; }), btn('Save workout', async () => { if (!reps)
        throw Error('No repetitions counted'); stop(); if(!pendingSave)pendingSave={sessionId:crypto.randomUUID(),data:{title:exerciseName+' camera session',exercise:exerciseName,date:accountDay(c),reps,sets:1,source:'Camera'}};saving=true;try{await c.api('/api/health/camera-session','POST',pendingSave);pendingSave=null;counter.reset();reps=0;count.textContent='0';await c.refresh();}finally{saving=false;} }), btn('Reset count', () => { if(saving)throw Error('Save in progress');if(pendingSave&&!confirm('Discard the unsaved session? A previous save may have reached the server.'))return;pendingSave=null; reps = 0; counter.reset(); count.textContent = '0'; })), notice('Camera frames are processed in the browser, not uploaded by VEYLQON. Model assets are downloaded from external CDNs. A full stable extended–flexed–extended cycle is required. Counting accuracy depends on lighting, camera angle and form; not medical or injury assessment.')));
}
function hub(c) { const a = c.get('nh.activities'), w = c.get('nh.workouts'), day=accountDay(c), todayA = a.filter(x => x.date === day); return page('Health Hub', 'Train, recover and improve.', metrics(metric('Distance today', sum(todayA.filter(x=>x.source!=='Sensor'), x => x.distance).toFixed(2) + ' km'), metric('Steps logged', sum(todayA, x => x.steps)), metric('Workout reps today', sum(w.filter(x => x.date === day), x => x.reps)), metric('Water today', sum(c.get('nh.water').filter(x => x.date === day), x => x.ml) + ' ml')), grid(card(h2('Record activity'), muted('Running, walking, cycling and hiking'), btn('Start GPS', () => c.go('health', 'gps'), 'primary')), card(h2('VEYLQON Motion'), muted('Camera-based exercise tracking'), btn('Open camera', () => c.go('health', 'motion'))), card(h2('Daily Quest'), muted('Build your personal progression'), btn('Open quests', () => c.go('health', 'quests'))), card(h2('Health Coach'), muted('Generate example workout and meal plans'), btn('Open coach',()=>c.go('health','coach'))),card(h2('Daily nutrition'),muted('Log meals and plan your week'),btn('Nutrition',()=>c.go('health','nutrition'))),card(h2('Hydration & recovery'),row(btn('Water',()=>c.go('health','water')),btn('Sleep',()=>c.go('health','sleep')))))); }
function history(c) { return page('Activity History', 'Recorded activities with pace and route previews.', recordsPanel(c), importGpx(c), recordList(c, 'nh.activities', { actions: r => r.route ? [btn('Export GPX', () => { let pts; try {
            pts = JSON.parse(r.route);
        }
        catch {
            throw Error('Invalid route');
        } ; if (!Array.isArray(pts) || !pts.length)
            throw Error('No route points'); const lines = pts.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map((p,i) => `${i&&p.segment?'</trkseg><trkseg>':''}<trkpt lat="${p.lat}" lon="${p.lon}">${Number.isFinite(p.time) ? '<time>' + new Date(p.time).toISOString() + '</time>' : ''}</trkpt>`); download('nova-activity.gpx', '<?xml version="1.0"?><gpx version="1.1" creator="VEYLQON" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>' + lines.join('') + '</trkseg></trk></gpx>', 'application/gpx+xml'); }, 'small')] : [], detail: activityDetails })); }
export default { id: 'health', code: 'NH', name: 'VEYLQON Health', color: '#22c55e', description: 'Sports, wellness and self-development', sections: [['hub', 'Health Hub', hub], ['gps', 'Record Activity', gpsRecorder], ['history', 'Activity History', history], ['steps', 'Step Tracker', steps], ['motion', 'VEYLQON Motion', motion], ['quests', 'VEYLQON Quest', questPage], ['workout', 'Workout Studio', workoutPage], ['train', 'Training Planner', trainingPage], ['nutrition', 'Nutrition', nutrition], ['water', 'Hydration', hydration], ['sleep', 'Sleep & Recovery', sleep], ['body', 'Measurements', body], ['analytics', 'Health Analytics', wellnessAnalytics], ['coach','Health Coach',coach], ['devices', 'Device Integrations', devices]] };
