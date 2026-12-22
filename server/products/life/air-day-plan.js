import {assert,parseRow} from '../../core/util.js';
import {createRecord} from '../../core/records.js';
import {scheduleFor,toMin,fmt,overlaps} from '../../../web/core/productivity-model.js';
import {occurrence} from '../../../web/core/life-planning-model.js';
import {wallTime} from '../../../web/core/reminder-model.js';
import {validDay} from '../../../web/core/finance-model.js';

const kinds=['lo.tasks','lo.events','lo.plans'];
export function dayPlanSnapshot(rows,day) {
    const get=k=>rows.filter(r=>r.kind===k&&!r.deleted);
    const busy=scheduleFor(get,day).map(({title,start,end})=>({title,start,end}));
    for(const e of get('lo.events'))if(e.allDay&&occurrence(e,day)) busy.push({title:e.title,start:0,end:1440});
    busy.sort((a,b)=>a.start-b.start);
    const tasks=get('lo.tasks');
    const scheduled=new Set(get('lo.plans').filter(r=>r.date===day).map(r=>r.task).filter(Boolean));
    const rank={Urgent:0,High:1,Medium:2,Low:3};
    const available=tasks.filter(t=>t.status!=='Completed'&&(!t.start||t.start<=day)&&!scheduled.has(t.id)&&(!t.dependency||tasks.some(x=>x.id===t.dependency&&x.status==='Completed')))
        .sort((a,b)=>(rank[a.priority]??2)-(rank[b.priority]??2)||(a.due||'9999').localeCompare(b.due||'9999')||a.id.localeCompare(b.id));
    return {busy,available};
}
export function proposeAirDay(rows,day,start,end) {
    const {busy,available}=dayPlanSnapshot(rows,day),occupied=[...busy],proposed=[],unplaced=[];
    for(const task of available) {
        const duration=Math.max(1,Math.ceil(task.estimate||25));
        let cursor=start;
        while(cursor+duration<=end&&proposed.length<20) {
            const hit=occupied.find(b=>overlaps({start:cursor,end:cursor+duration},b));
            if(hit){cursor=hit.end;continue;}
            proposed.push({task:task.id,title:task.title,start:fmt(cursor),minutes:duration});
            occupied.push({start:cursor,end:cursor+duration});break;
        }
        if(!proposed.some(p=>p.task===task.id))unplaced.push(task.title);
    }
    return {busy:busy.slice(0,100),proposed,unplaced:unplaced.slice(0,100),unplacedCount:unplaced.length};
}
async function sourceRows(db,owner){
    return (await db.query('SELECT * FROM nx2_records WHERE owner=? AND deleted=0 AND kind IN (?,?,?)',[owner,...kinds])).rows.map(parseRow);
}
function windowOf(input,localNow) {
    assert(input&&validDay(input.day)&&input.day>=localNow.slice(0,10),'Choose today or a future day');
    const start=toMin(input.start),end=toMin(input.end);
    assert(Number.isFinite(start)&&Number.isFinite(end)&&end>start,'Choose valid work hours');
    assert(input.day!==localNow.slice(0,10)||start>=toMin(localNow.slice(11,16)),'Choose work hours that have not passed');
    return {day:input.day,start,end};
}
export function validateAirDay(rows,day,start,end,blocks) {
    assert(Array.isArray(blocks)&&blocks.length>=1&&blocks.length<=20,'Choose one to twenty blocks');
    const {busy,available}=dayPlanSnapshot(rows,day),occupied=[...busy],seen=new Set();
    return blocks.map(b=>{
        assert(b&&typeof b.task==='string'&&!seen.has(b.task),'A task must appear at most once');
        const task=available.find(t=>t.id===b.task);
        assert(task&&task.title===b.title,'A linked task changed or is already planned. Generate again.',409);
        const from=toMin(b.start),minutes=b.minutes;
        assert(Number.isFinite(from)&&Number.isInteger(minutes)&&minutes>0&&from>=start&&from+minutes<=end,'A block is outside your selected hours');
        assert(!occupied.some(x=>overlaps({start:from,end:from+minutes},x)),'Blocks overlap. Generate again or change times.',409);
        occupied.push({start:from,end:from+minutes});seen.add(b.task);
        return {title:task.title,task:task.id,date:day,start:fmt(from),minutes,done:false};
    });
}
export default async function airDayPlan({db,user,path,method,body,send}){
    if(method!=='POST'||!['/api/life/air-day-draft','/api/life/air-day-save'].includes(path))return false;
    assert(user?.id,'Sign in required',401);
    const b=await body(),owner=user.id,localNow=wallTime(new Date(),user.timezone||'UTC');
    const {day,start,end}=windowOf(b,localNow);
    if(path.endsWith('draft')){
        assert(b.consent===true,'Allow AIR to read Life OS tasks and calendar for this draft',403);
        return send(proposeAirDay(await sourceRows(db,owner),day,start,end));
    }
    assert(b.confirm===true,'Review and confirm the schedule before saving',403);
    return send(await db.transaction(async tx=>{
        const account=(await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner])).rows[0];
        assert(account,'Account unavailable',404);
        const data=validateAirDay(await sourceRows(tx,owner),day,start,end,b.blocks);
        for(const row of data)await createRecord(tx,owner,'lo.plans',row);
        return {saved:data.length};
    }));
}
