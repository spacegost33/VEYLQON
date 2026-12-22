import {box,row,btn,el,muted,modal,input,toast} from './ui.js';
import {fmt,toMin} from './productivity-model.js';
import {wallTime} from './reminder-model.js';

export function openAirDayPlan(c) {
    const owner=c.user?.id;
    if(!owner)throw Error('Sign in to use AIR');
    const clock=wallTime(new Date(),c.user.timezone||'UTC'),now=toMin(clock.slice(11,16));
    const next=Math.max(9*60,Math.ceil((now+1)/15)*15);
    const tomorrow=new Date(clock.slice(0,10)+'T00:00:00Z');tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
    const day=input('Date','date',next>=23*60?tomorrow.toISOString().slice(0,10):clock.slice(0,10),{min:clock.slice(0,10)});
    const start=input('Earliest start','time',fmt(next>=23*60?9*60:next));
    const end=input('Latest finish','time',fmt(next>=23*60?18*60:Math.min(1439,Math.max(18*60,next+60))));
    const permission=el('input',{type:'checkbox'}),stage=box(),status=el('p',{role:'status','aria-live':'polite'});
    let active=true,busy=false,dialog,version=0;
    const same=()=>active&&c.user?.id===owner;
    const fields=()=>({day:day.input.value,start:start.input.value,end:end.input.value});
    const generate=btn('Generate draft',async()=>{
        if(!same()||busy)return;
        if(!permission.checked)throw Error('Allow AIR to read these Life OS records first.');
        const args=fields(),v=++version;busy=true;stage.replaceChildren();status.textContent='Checking available time…';
        try{
            const draft=await c.api('/api/life/air-day-draft','POST',{...args,consent:true});
            if(!same()||v!==version)return;
            const editors=draft.proposed.map(p=>{
                const include=el('input',{type:'checkbox',checked:true}),time=input('Start','time',p.start),minutes=input('Minutes','number',p.minutes,{min:1,max:1440,step:1});
                return {p,include,time,minutes,node:box(el('label',{class:'check-field'},include,p.title),row(time.node,minutes.node))};
            });
            status.textContent=draft.proposed.length?'Review, remove or edit proposed blocks. Nothing has been saved.':'No eligible task fits the available hours.';
            stage.replaceChildren(...[
                draft.busy.length?box(muted('Existing commitments (not changed)'),...draft.busy.map(b=>muted(fmt(b.start)+'–'+fmt(b.end)+' · '+b.title))):null,
                ...editors.map(x=>x.node),
                draft.unplacedCount?muted(draft.unplacedCount+' task(s) could not fit: '+draft.unplaced.join(', ')):null,
                editors.length?btn('Confirm and save selected blocks',async()=>{
                    if(!same()||busy||v!==version||!permission.checked)return;
                    const selected=editors.filter(x=>x.include.checked).map(x=>({...x.p,start:x.time.input.value,minutes:Number(x.minutes.input.value)}));
                    if(!selected.length)throw Error('Select at least one block.');
                    if(!confirm('Create '+selected.length+' Daily Planner blocks? Existing records will not be changed.'))return;
                    busy=true;try{
                        const result=await c.api('/api/life/air-day-save','POST',{...args,blocks:selected,confirm:true});
                        if(!same())return;stage.replaceChildren();toast('Saved '+result.saved+' planner blocks.');dialog.close();await c.refresh();
                    }finally{busy=false;}
                },'primary'):null].filter(Boolean));
        }finally{busy=false;}
    },'primary');
    for(const element of [day.input,start.input,end.input,permission])element.addEventListener('change',()=>{version++;stage.replaceChildren();status.textContent='Generate a fresh draft when ready.';});
    dialog=modal('AIR · Plan my day',box(
        muted('Use your own Life OS tasks, calendar and existing time blocks. No records are sent to an external AI provider. Other services are not accessed.'),
        row(day.node,start.node,end.node),el('label',{class:'check-field'},permission,'Allow AIR to read Life OS tasks, calendar and time blocks for this session'),
        generate,status,stage));
    dialog.classList.add('air-day-plan-dialog');
    dialog.setAttribute('aria-label','AIR · Plan my day');
    dialog.addEventListener('close',()=>{active=false;});
    c.cleanup?.(()=>{active=false;if(dialog.open)dialog.close();});
    return dialog;
}
