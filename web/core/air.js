import {lifeAgent} from '../products/ai/life-agent.js';
import {openAirDayPlan} from './air-day-plan.js';
import {airLanguages,localAirTime,airTime,detectAirLanguage,actionPrompt,normalizeVoiceCommand} from './air-language.js';
import {airIntent, invokeAir, controlAirRun} from './air-core.js';
import {activityRecorder} from './activity-session.js';
import {wallTime} from './reminder-model.js';
import {btn, box, el, h2, modal, muted, row, textarea} from './ui.js';

const threads='/api/health/coach/conversations';
const commands='Try “record my run”, “pause my run”, “resume my run”, or “open coach”.';
let account='', coachState=null, currentDialog=null;
export function setAirAccount(id) {
    if (id===account) return;
    currentDialog?.close();
    account=id;
    coachState=id?{id:null,items:[],retry:null,busy:false}:null;
}

export function openAir(c) {
    if (!account || c.user?.id!==account || currentDialog?.open) return;
    const owner=account, chat=coachState;
    const SpeechRecognition=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;
    const availableSpeech=typeof SpeechRecognition==='function'&&globalThis.isSecureContext;
    const live=()=>dialog.open&&account===owner&&c.user?.id===owner;
    const status=el('p',{class:'air-status',role:'status','aria-live':'polite'});
    const microphone=el('button',{type:'button',class:'btn',onClick:toggleListening},'Tap to speak');
    const sayReplies=el('input',{type:'checkbox'});
    const language=el('select',{'aria-label':'AIR spoken language'},...Object.entries({en:'English / mixed',kn:'ಕನ್ನಡ',hi:'हिन्दी'}).map(([value,label])=>el('option',{value},label)));
    const cloudConsent=el('input',{type:'checkbox'}), agentProvider=el('select',{'aria-label':'AIR AI provider'});
    const cloudOptions=box(el('label',{class:'field'},el('span',{},'Language understanding provider'),agentProvider),el('label',{class:'check-field'},cloudConsent,muted('Let AIR send requests it cannot understand locally to this AI provider. AIR does not send everyday microphone audio.')));

    const entry=textarea('Command or coach question');
    entry.input.setAttribute('maxlength','4000');
    entry.input.setAttribute('placeholder','Hey AIR, record my run');
    const allow=el('input',{type:'checkbox'}), coachConsent=el('input',{type:'checkbox'}), share=el('input',{type:'checkbox'});
    const provider=el('select',{'aria-label':'Coach AI provider'});
    const coachLog=el('div',{class:'air-conversation',tabindex:0,'aria-label':'Coach conversation'});
    const coachSettings=box(
        el('label',{class:'field'},el('span',{},'Coach AI provider'),provider),
        el('label',{class:'check-field'},coachConsent,muted('Send this question and recent messages in this conversation to the selected provider.')),
        el('label',{class:'check-field'},share,muted('Also share my active training plan and recent activity totals.'))
    );
    const runControls=box(
        el('label',{class:'check-field'},allow,muted('Allow AIR to start, pause or resume a run in this panel session.')),
        row(btn('Plan my day',()=>{dialog.close();openAirDayPlan(c);},'small'),btn('Task / reminder draft',()=>{dialog.close();modal('AIR · Life OS',lifeAgent(c,entry.input.value,true));},'small')),
        row(btn('Open Health recorder',()=>navigate('health','gps'),'small'),
            /Android/i.test(globalThis.navigator?.userAgent||'')?el('a',{class:'btn small',href:'novahealth://air'},'Open AIR in Health Android'):null),
        muted('Keep this tab visible for browser GPS. The Android app is better for screen-off runs.')
    );
    const modeAgent=el('button',{type:'button',class:'btn air-mode',onClick:()=>switchMode('agent')},'Agent');
    const modeCoach=el('button',{type:'button',class:'btn air-mode',onClick:()=>switchMode('coach')},'Health Coach');
    const submit=el('button',{type:'button',class:'btn primary',onClick:submitEntry},'Run command');
    const answer=el('button',{type:'button',class:'btn small',onClick:()=>speak(lastReply)},'Hear reply');
    const chips=el('div',{class:'row air-chips'},
        ...['Record my run','Pause my run','Resume my run'].map(command=>btn(command,()=>run(command),'small')));
    let mode='agent', recognition=null, timer=null, providers=null, lastReply='', runningAction=false, observedRun=false, awaitingFix=false, ended=false;
    const layout=el('div',{class:'stack air-content'},
        muted('One assistant for VEYLQON. Health is connected.'),
        row(modeAgent,modeCoach),status,answer,coachLog,entry.node,
        availableSpeech?muted('Your browser’s speech service may process audio. AIR listens only after you tap the mic.'):muted('Voice input isn’t available in this browser. Type instead.'),
        row(availableSpeech?microphone:null,submit),chips,
        el('label',{class:'check-field'},sayReplies,muted('Speak AIR replies aloud.')),
        el('label',{class:'field'},el('span',{},'Spoken language'),language),runControls,cloudOptions,coachSettings
    );
    const dialog=modal('✦ VEYLQON AIR',layout);
    dialog.classList.add('air-dialog');
    dialog.setAttribute('aria-label','VEYLQON AIR');
    currentDialog=dialog;
    dialog.addEventListener('close',end,{once:true});
    document.addEventListener('visibilitychange',onVisibility);
    c.cleanup?.(()=>{if(dialog.open)dialog.close();end();});
    const unsubscribe=activityRecorder.subscribe(healthUpdate);
    provider.onchange=()=>{coachConsent.checked=false;sync();};agentProvider.onchange=()=>{cloudConsent.checked=false;sync();};
    coachConsent.onchange=sync;
    entry.input.addEventListener('keydown',e=>{
        if(e.key==='Enter'&&(mode==='agent'||e.ctrlKey)){e.preventDefault();submitEntry();}
    });
    switchMode('agent');sync();dialog.querySelector('button')?.focus({preventScroll:true});

    function navigate(product,section){if(live()){dialog.close();c.go(product,section);}}
    function speak(text){
        if (!text||!live()||document.hidden||!globalThis.speechSynthesis||typeof globalThis.SpeechSynthesisUtterance!=='function') return;
        globalThis.speechSynthesis.cancel();
        const line=new SpeechSynthesisUtterance(text.slice(0,3000).replace(/[*#`]/g,''));
        line.lang=airLanguages[detectAirLanguage(text,'auto')]||'en-IN';line.rate=.94;globalThis.speechSynthesis.speak(line);
    }
    function report(text,voice=false) {
        if(!live())return;
        status.textContent=text;
        if(voice&&sayReplies.checked)speak(text);
    }
    function onVisibility(){if(document.hidden){stopListening();globalThis.speechSynthesis?.cancel();}}
    function end(){
        if(ended)return;
        ended=true;
        stopListening();
        globalThis.speechSynthesis?.cancel();
        document.removeEventListener('visibilitychange',onVisibility);
        unsubscribe();
        if(currentDialog===dialog)currentDialog=null;
        if(!dialog.open)dialog.remove();
    }
    function sync(){
        if(!live())return;
        const busy=runningAction||chat.busy||!!recognition;
        runControls.hidden=chips.hidden=mode!=='agent';
        coachSettings.hidden=coachLog.hidden=mode!=='coach';
        modeAgent.disabled=modeCoach.disabled=busy;
        modeAgent.setAttribute('aria-pressed',String(mode==='agent'));
        modeCoach.setAttribute('aria-pressed',String(mode==='coach'));
        allow.disabled=entry.input.disabled=provider.disabled=coachConsent.disabled=share.disabled=agentProvider.disabled=cloudConsent.disabled=language.disabled=busy;cloudOptions.hidden=mode!=='agent';
        microphone.disabled=runningAction||chat.busy;
        submit.disabled=busy||(mode==='coach'&&(!provider.value||!coachConsent.checked));
        submit.textContent=mode==='agent'?'Run command':'Send to coach';
        answer.hidden=mode!=='coach'||!lastReply||!globalThis.speechSynthesis;
        answer.disabled=busy;
    }
    function switchMode(next) {
        if (!live()||runningAction||chat.busy||recognition)return;
        mode=next;
        entry.input.value='';
        coachConsent.checked=false;share.checked=false;
        entry.input.setAttribute('placeholder',mode==='agent'?'Hey AIR, record my run':'What should I focus on in my next run?');
        status.textContent=mode==='agent'?commands:'Review your question before sending.';
        if(mode==='coach'){paintChat();}loadProviders();
        sync();
    }
    function stopListening(){
        if(!recognition)return;
        const turn=recognition;
        clearTimeout(timer);
        recognition=null;
        turn.onend=turn.onerror=turn.onresult=null;
        try{turn.abort();}catch{}
        microphone.textContent='Tap to speak';
        sync();
    }
    function toggleListening(){
        if(!availableSpeech||!live()||document.hidden||runningAction||chat.busy)return;
        if(recognition){stopListening();report('Listening cancelled.');return;}
        globalThis.speechSynthesis?.cancel();
        let heard='',failed=false;
        try {
            const turn=new SpeechRecognition();
            recognition=turn;
            turn.lang=airLanguages[language.value]||'en-IN';turn.continuous=false;turn.interimResults=false;turn.maxAlternatives=1;
            turn.onresult=e=>{if(recognition===turn&&e.results[e.resultIndex]?.isFinal)heard=e.results[e.resultIndex][0]?.transcript?.trim()||'';};
            turn.onerror=()=>{
                if(recognition!==turn)return;failed=true;
                report('Speech recognition was unavailable. Type the command or try the mic again.');
            };
            turn.onend=()=>{
                if(recognition!==turn)return;
                stopListening();
                if(failed||!live()||document.hidden)return;
                if(!heard){report('No speech heard. Try again or type instead.');return;}
                if(mode==='agent'){entry.input.value=heard.slice(0,1200);run(heard);}
                else{entry.input.value=heard.slice(0,4000);report('Review the transcript before sending.');}
            };
            turn.start();
            microphone.textContent='Cancel listening';report('Listening…');sync();
            timer=setTimeout(()=>{if(recognition===turn){stopListening();report('Listening timed out.');}},15000);
        } catch {stopListening();report('The microphone could not start. Type instead.');}
    }
    function healthUpdate(){
        if(!observedRun||!live()||mode!=='agent'||runningAction)return;
        const s=activityRecorder.snapshot();
        if(!s.running){observedRun=false;report(s.status,true);}
        else if(awaitingFix&&s.draft.points.length&&s.status.startsWith('Tracking · GPS accuracy')){
            awaitingFix=false;report('GPS acquired. Your run is recording.',true);
        }
    }
    async function run(text){
        if(!live()||mode!=='agent'||runningAction||recognition||document.hidden)return;
        text=normalizeVoiceCommand(text);
        if(!text){report('How can I help?');return;}
        const preferred=language.value||'en';
        let id=airIntent(text),resultLanguage=detectAirLanguage(text,'auto'),fromAI=false;
        if(localAirTime(text)){report(airTime(resultLanguage),true);return;}
        if(!id){
            if(!cloudConsent.checked||!agentProvider.value){report('VEYLQON AIR model is not connected, or permission has not been granted. '+commands);return;}
            runningAction=true;sync();
            try{
                const result=await c.api('/api/ai/air-intent','POST',{provider:agentProvider.value,consent:true,text,language:preferred==='en'?'auto':preferred});
                if(!live())return;
                id=result.action;resultLanguage=result.language;fromAI=true;
                if(id==='time.now'){report(airTime(resultLanguage),true);return;}
                if(id==='answer'||id==='clarify'){report(result.reply,true);return;}
            }catch(e){report(e.message||'AIR could not understand that request.');return;}
            finally{runningAction=false;sync();}
        }
        if(!live()||document.hidden)return;
        if((id==='health.run.finish'||/^health\.(?:map|history|feed|progress|messages|profile)\.open$/.test(id))){report('Open the VEYLQON Health Android app for that screen.');return;}
        if(id==='health.coach.open'){
            await invokeAir(id,{account:owner,grants:new Set(),handlers:{[id]:()=>switchMode('coach')}});
            return;
        }
        if(id==='life.plan.open'){
            dialog.close();openAirDayPlan(c);
            return;
        }
        if(id==='life.capture'){dialog.close();modal('AIR · Life OS',lifeAgent(c,text,true));return;}
        if(fromAI && id.startsWith('health.run.')){
            if(!allow.checked){report('Allow AIR to control workouts for this session first.');return;}
            const prompt=actionPrompt(id,resultLanguage);
            if(!prompt||!confirm(prompt)){report('No action taken.');return;}
        }
        runningAction=true;sync();
        try {
            const action=id.slice(id.lastIndexOf('.')+1);
            const response=await invokeAir(id,{
                account:owner,grants:new Set(allow.checked?['health.recordWorkout']:[]),
                handlers:{[id]:()=>controlAirRun(action,{
                    read:()=>{const s=activityRecorder.snapshot();return s.draft?{...s.draft,lastFix:s.draft.points.at(-1)?.time}:null;},
                    start:()=>activityRecorder.start('Run',wallTime(new Date(),c.user.timezone||'UTC').slice(0,10)),
                    stop:()=>activityRecorder.pause(),showTrack:()=>{}
                })}
            });
            if(!live())return;
            const s=activityRecorder.snapshot();
            observedRun=s.running;awaitingFix=s.running&&!s.draft.points.length;
            if(awaitingFix){
                report('GPS requested. Waiting for a location fix. Keep this tab open.',true);
            }else report(response,true);
        } catch(e){ report(e.message||'AIR could not control this run.'); }
        finally {runningAction=false;sync();}
    }
    function submitEntry() {
        if(mode==='agent')run(entry.input.value.trim());else sendCoach();
    }
    async function loadProviders(){
        if(providers)return;
        try{
            const list=await c.api('/api/ai/providers');
            if(!live())return;
            providers=(Array.isArray(list)?list:[]).filter(p=>p.available&&p.id==='veylqon');
            provider.replaceChildren(...providers.filter(p=>p.chatAvailable).map(p=>el('option',{value:p.id},p.id)));
            agentProvider.replaceChildren(...providers.map(p=>el('option',{value:p.id},p.id)));
            if(providers.length){agentProvider.value=providers[0].id;provider.value=providers.find(p=>p.chatAvailable)?.id||'';}
            if(mode==='coach'&&!provider.value)report('The larger VEYLQON model is not connected.');
        }catch{if(mode==='coach')report('Could not load Health Coach providers. Try opening Coach again.');}
        sync();
    }
    function paintChat(){
        lastReply=chat.items.filter(x=>x.reply).at(-1)?.reply||'';
        coachLog.replaceChildren(...chat.items.slice(-12).map(turn=>box(
            el('p',{class:'air-turn'},el('strong',{},'You: '),turn.question),
            turn.reply?el('p',{class:'air-turn air-coach-turn'},el('strong',{},'AIR: '),turn.reply):null
        )));
        sync();
    }
    async function sendCoach(){
        if(!live()||chat.busy||recognition||!coachConsent.checked||!providers?.some(x=>x.id===provider.value))return;
        const question=entry.input.value.trim();
        if(!question||question.length>4000){report('Enter a question of 1–4,000 characters.');return;}
        const choice=provider.value, shareTraining=share.checked;
        chat.id ||= crypto.randomUUID();
        const id=chat.retry?.question===question?chat.retry.id:crypto.randomUUID();
        chat.retry={id,question};chat.busy=true;report('AIR Coach is responding…');sync();
        try{
            await c.api(threads,'POST',{id:chat.id});
            if(c.user?.id!==owner||account!==owner)return;
            const result=await c.api(threads+'/'+chat.id+'/turns','POST',{id,question,provider:choice,consent:true,shareTraining});
            chat.items=Array.isArray(result.items)?result.items:[];
            chat.retry=null;
            if(live()){
                entry.input.value='';coachConsent.checked=false;paintChat();
                const reply=chat.items.find(x=>x.id===id)?.reply;
                report(reply?'Reply received.':'No reply received.');
                if(reply&&sayReplies.checked)speak(reply);
            }
        }catch(e){report(e.message||'Coach could not reply. Your draft is still here.');}
        finally{chat.busy=false;sync();}
    }
}
