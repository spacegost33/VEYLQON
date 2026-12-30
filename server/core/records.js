import {conversationMessages} from '../../web/core/ai-workspace.js';
import {parseSets,questSummary,trainingKey} from '../../web/core/fitness-model.js';
import {haversine} from '../../web/core/domain.js';
import {routePoints,routeStats} from '../../web/core/activity-model.js';
import {normalizeTax,normalizeInvoice,normalizeSplit,splitShares} from '../../web/core/finance-final.js';
import {moneyValue,advanceBill} from '../../web/core/financial-planning.js';
import {paise,rupees} from '../../web/core/finance-model.js';
import {validDay,validAmount,categoryKey,budgetStatus,transactionKey,nextRecurringDay} from '../../web/core/finance-model.js';
import {wallTime} from '../../web/core/reminder-model.js';
import { normalizeQuestion,normalizeRoadmap } from '../../web/core/academic-model.js';
import { normalizeCourse,courseLessons } from '../../web/core/learn-model.js';
import ai from '../products/ai/schema.js';
import life from '../products/life/schema.js';
import learn from '../products/learn/schema.js';
import finance from '../products/finance/schema.js';
import health from '../products/health/schema.js';
import {effectiveHealthPrivacy} from '../products/health/privacy.js';
import store from '../products/store/schema.js';
import {findVisibleListing} from '../products/store/sellers.js';
import dev from '../products/developer/schema.js';
import pay from '../products/pay/schema.js';
import account from '../products/account/schema.js';
import meet from '../products/meet/schema.js';
import { validate } from './schema.js';
import { assert, uuid, now, parseRow, digest } from './util.js';
export const schemas = { ...life, ...learn, ...finance, ...health, ...store, ...dev, ...pay, ...account, ...meet, ...ai };
export async function listRecords(db, owner) { return (await db.query('SELECT * FROM nx2_records WHERE owner=? ORDER BY updated DESC LIMIT 5000', [owner])).rows.map(parseRow); }
async function checked(db, owner, kind, input, id) {
    const schema = schemas[kind];
    assert(typeof kind === 'string' && Object.hasOwn(schemas, kind), 'Unknown collection', 404);
    const data = validate(schema, input);
    if(kind==='nd.snippets'&&typeof input.code==='string')data.code=input.code;
    if(kind==='ai.chats'){try{data.messages=JSON.stringify(conversationMessages(data.messages||'[]'));}catch(e){assert(false,'Invalid conversation JSON');}}
    if(['nf.transactions','nf.recurring'].includes(kind)&&data.type!=='Transfer')data.destination='';
    for (const [k, f] of Object.entries(schema.fields)) {
        if (f.type === 'ref' && data[k]) {
            const q = f.ref === 'cloud.files' ? await db.query('SELECT id FROM nx2_files WHERE id=? AND owner=?', [data[k], owner]) : await db.query('SELECT id FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0', [data[k], owner, f.ref]);
            assert(q.rows.length, `Invalid linked ${f.label}`);
        }
    }
    if (kind === 'lo.tasks' && data.dependency) {
        let cursor = data.dependency;
        const visited = new Set([id]);
        while (cursor) {
            assert(!visited.has(cursor), 'Circular task dependency');
            visited.add(cursor);
            const rr = await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=?', [cursor, owner, kind]);
            cursor = rr.rows[0] ? JSON.parse(rr.rows[0].data).dependency : '';
        }
    }
    if (kind === 'lo.events') {
        for(const value of [data.start,data.end]){const d=new Date(value.slice(0,10)+'T00:00:00Z');assert(Number.isFinite(+d)&&d.toISOString().slice(0,10)===value.slice(0,10)&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value.slice(11)),'Invalid event date or time');}
        if(data.allDay){data.start=data.start.slice(0,10)+'T00:00';data.end=data.end.slice(0,10)+'T23:59';}
        assert(data.end > data.start, 'End must be after start');
    }
    if(kind==='lo.habits'&&data.starts){const d=new Date(data.starts+'T00:00:00Z');assert(Number.isFinite(+d)&&d.toISOString().slice(0,10)===data.starts,'Invalid habit start date');}
    if(kind==='lo.habits'&&data.frequency==='Custom'){
        const days=data.days.split(',').map(x=>x.trim().toLowerCase());assert(days.length&&days.every(x=>['mon','tue','wed','thu','fri','sat','sun'].includes(x)),'Use comma-separated days: Mon,Tue,Wed,Thu,Fri,Sat,Sun');
    }
    if(kind==='nh.activities'&&data.route){const pts=routePoints(data.route);assert(pts.length>=2,'Invalid GPS route');assert(pts.every((p,i)=>!i||p.time>pts[i-1].time),'GPS timestamps must increase');const distance=pts.slice(1).reduce((n,p,i)=>n+(p.segment?0:haversine(pts[i],p)),0);assert(distance<=1000,'GPS route too long');}
    if(kind==='nh.activities'&&data.gearId){const gear=(await db.query("SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind='nh.fitvyn_gear' AND deleted=0",[data.gearId,owner])).rows[0];assert(gear,'Gear not found',404);const g=JSON.parse(gear.data);assert(g.sport===data.type,'Gear sport does not match activity');const prior=(await db.query("SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind='nh.activities'",[id,owner])).rows[0];assert(!g.retired||prior&&JSON.parse(prior.data).gearId===data.gearId,'Gear has been retired',409);}
    if(kind.startsWith('nh.'))for(const [k,f] of Object.entries(schema.fields))if(f.type==='date'&&data[k])assert(validDay(data[k]),'Invalid health date');
    if(kind==='nh.measurements'){assert(data.weight||data.height||data.waist||data.hip||data.chest,'Log at least one measurement');assert(!data.weight||data.weight>=1,'Invalid weight');assert(!data.height||data.height>=30,'Invalid height');}
    if(kind==='nh.quests'){assert(/^\s*[0-6](\s*,\s*[0-6])*\s*$/.test(data.recoveryDays)||data.recoveryDays==='', 'Rest weekdays must be comma-separated 0–6');}
    if(kind==='nh.workouts'&&data.setDetails){let sets;try{sets=parseSets(data.setDetails);}catch(e){assert(false,e.message);}data.sets=sets.length;data.reps=sets.reduce((n,s)=>n+s.reps,0);assert(data.reps<=10000,'Total repetitions exceed limit');data.weight=0;data.setDetails=sets.map(s=>`${s.reps} | ${s.weight}`).join('\n');}
    if(kind==='nh.workouts')assert(data.reps>0||data.seconds>0,'Record repetitions or duration');
    if (kind === 'nh.questlogs') {
        const q = (await db.query('SELECT id FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0', [data.quest, owner, 'nh.quests'])).rows[0];
        assert(q, 'Invalid quest');
        const logs = (await db.query('SELECT id,data FROM nx2_records WHERE owner=? AND kind=? AND deleted=0', [owner, kind])).rows;
        assert(!logs.some(r => r.id !== id && JSON.parse(r.data).quest === data.quest && JSON.parse(r.data).date === data.date), 'Quest day already recorded', 409);
    }
    if (['lo.focus','lo.journal','lo.plans'].includes(kind)) {
        const date=new Date(data.date+'T00:00:00Z');assert(Number.isFinite(+date)&&date.toISOString().slice(0,10)===data.date,'Invalid calendar date');
    }
    if (kind === 'lo.plans'||kind==='lo.routines'){
        assert(/^([01]\d|2[0-3]):[0-5]\d$/.test(data.start), 'Use HH:MM');
        const [h,m]=data.start.split(':').map(Number);assert(h*60+m+data.minutes<=1440,'Block must end by midnight');
        if(kind==='lo.routines'&&data.days)assert(data.days.split(',').every(d=>['mon','tue','wed','thu','fri','sat','sun'].includes(d.trim().toLowerCase())),'Use comma-separated weekdays');
    }
    if(kind==='lo.reminders'){
        const d=new Date(data.due.slice(0,10)+'T00:00:00Z');assert(Number.isFinite(+d)&&d.toISOString().slice(0,10)===data.due.slice(0,10)&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(data.due.slice(11)),'Invalid reminder date or time');
        if(data.timezone){try{new Intl.DateTimeFormat('en',{timeZone:data.timezone});}catch{assert(false,'Invalid time zone');}}
    }
    if(['nf.tax','np.invoices','np.splits'].includes(kind)){try{Object.assign(data,kind==='nf.tax'?normalizeTax(data):kind==='np.invoices'?normalizeInvoice(data):normalizeSplit(data));}catch(e){assert(false,e.message);}}
    if(kind==='np.splits'){const old=(await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=?',[id,owner,kind])).rows[0];if(old){const before=JSON.parse(old.data);let hasPaid=false;try{hasPaid=splitShares(before).some(x=>x.settled);}catch{} if(hasPaid)assert(before.amount===data.amount&&before.people===data.people&&(before.names||'')===data.names,'Reset recorded settlements before changing the split participants or amount',409);}}
    if(kind==='np.records'){assert(validAmount(data.amount),'Payment amount must be positive with at most two decimals');assert(validDay(data.date),'Invalid payment date');}
    if (['nf.transactions','nf.recurring'].includes(kind)) {
        assert(validAmount(data.amount),'Amount must be positive with at most two decimal places');
        assert(validDay(data.date||data.nextDue),'Invalid transaction date');
        const existing=(await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=?',[id,owner,kind])).rows[0];const old=existing?JSON.parse(existing.data):{};for(const key of ['account','destination'])if(data[key]&&(key!=='destination'||data.type==='Transfer')&&data[key]!==old[key]){const a=(await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0',[data[key],owner,'nf.accounts'])).rows[0];assert(a&&!JSON.parse(a.data).archived,'Choose an active financial account');}
        if(kind==='nf.transactions'&&data.payment){
            const payment=(await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0',[data.payment,owner,'np.records'])).rows[0];assert(payment,'Manual payment record not found');const p=JSON.parse(payment.data);
            assert(data.amount===p.amount&&data.date===p.date&&data.type===(p.direction==='Sent'?'Expense':'Income'),'Linked payment amount, date and direction must match the manual record');
            const rows=(await db.query('SELECT id,data FROM nx2_records WHERE owner=? AND kind=? AND deleted=0',[owner,kind])).rows;assert(!rows.some(r=>r.id!==id&&JSON.parse(r.data).payment===data.payment),'Manual payment already recorded in Finance',409);
        }
    }
    const planAmounts={'nf.savings':['target','saved'],'nf.bills':['amount'],'nf.debts':['principal','outstanding'],'nf.investments':['cost','value'],'nf.planlogs':['amount','interest','before','after']};
    if(Object.hasOwn(planAmounts,kind)){for(const k of planAmounts[kind])assert(moneyValue(data[k]),'Money fields require nonnegative amounts with up to two decimals');for(const [k,f] of Object.entries(schema.fields))if(f.type==='date'&&data[k])assert(validDay(data[k]),'Invalid financial date');}
    if(kind==='nf.bills'&&!data.anchor)data.anchor=Number(data.due.slice(8));
    if(kind==='nf.accounts')assert(Math.abs(data.opening*100-Math.round(data.opening*100))<.0001,'Opening balance must have at most two decimal places');
    if(kind==='nf.budgets'){assert(validAmount(data.limit),'Invalid budget limit');const rows=(await db.query('SELECT id,data FROM nx2_records WHERE owner=? AND kind=? AND deleted=0',[owner,kind])).rows;assert(!rows.some(r=>{const b=JSON.parse(r.data);return r.id!==id&&categoryKey(b.category)===categoryKey(data.category)&&(b.period||'Monthly')===data.period;}),'A budget already exists for this category and period',409);}
    if (['nf.transactions','nf.recurring'].includes(kind) && data.type === 'Transfer')
        assert(data.destination && data.destination !== data.account, 'Transfer requires a different destination account');
    if (['nf.transactions','nf.recurring'].includes(kind) && data.type !== 'Transfer')
        data.destination = '';
    if(kind==='ns.cart'||kind==='ns.wishlist'){const listing=await findVisibleListing(db,data.listing,owner);assert(listing&&listing.market_visible===1,'Listing unavailable',404);if(kind==='ns.cart')assert(listing.owner!==owner,'Cannot add your own listing');const existing=(await db.query('SELECT id,data FROM nx2_records WHERE owner=? AND kind=? AND deleted=0',[owner,kind])).rows;assert(!existing.some(row=>row.id!==id&&JSON.parse(row.data).listing===data.listing),'Already saved',409);}
    if(kind==='nl.lessonnotes'){const row=(await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0',[data.course,owner,'nl.courses'])).rows[0];assert(row&&courseLessons(JSON.parse(row.data)).some(l=>l.key===data.lesson),'Lesson not found');}
    if (kind === 'nl.courses') { try {normalizeCourse(data);}catch(e){assert(false,e.message);} assert(data.completed <= data.total, 'Completed lessons exceed total'); }
    if (['nl.questions','nl.roadmaps'].includes(kind)){try{if(kind==='nl.questions')normalizeQuestion(data);else normalizeRoadmap(data);}catch(e){assert(false,e.message);}}
    if (kind.startsWith('nl.')) for(const [k,f] of Object.entries(schema.fields)) if(f.type==='date'&&data[k]){const d=new Date(data[k]+'T00:00:00Z');assert(Number.isFinite(+d)&&d.toISOString().slice(0,10)===data[k],'Invalid academic date');}
    if (kind === 'nl.results')
        assert(data.correct <= data.total, 'Correct answers exceed total');
    if (kind === 'lo.tasks') {
        for(const date of [data.start,data.due,data.completed])if(date){const parsed=new Date(date+'T00:00:00Z');assert(Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===date,'Invalid task date');}
        assert(!data.start||!data.due||data.start<=data.due,'Start date must not be after deadline');
        if (data.status === 'Completed' && !data.completed)
            data.completed = now().slice(0, 10);
        if (data.status !== 'Completed')
            data.completed = '';
    }
    return data;
}
// Repeat dates are calendar dates, independent of server timezone.
function repeatDate(day,repeat){const d=new Date(day+'T00:00:00Z');if(repeat==='Monthly'){const n=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(n,last));}else d.setUTCDate(d.getUTCDate()+(repeat==='Weekly'?7:1));return d.toISOString().slice(0,10);}
function repeatId(id){const h=digest('nova-task-repeat-v1:'+id).slice(0,32);return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');}
async function patchTask(db,owner,id,b){
    return db.transaction(async tx=>{
        const row=(await tx.query('SELECT * FROM nx2_records WHERE id=? AND owner=? AND kind=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[id,owner,'lo.tasks'])).rows[0];
        assert(row,'Record not found',404);assert(b.revision===row.revision,'Record changed on another device. Refresh.',409);
        const old=JSON.parse(row.data),data=b.data?await checked(tx,owner,'lo.tasks',b.data,id):old;
        const deleted=b.deleted===undefined?row.deleted:b.deleted===true?1:0;
        const completed=!deleted&&!row.deleted&&old.status!=='Completed'&&data.status==='Completed';
        if(completed&&data.dependency){const dep=(await tx.query('SELECT data,deleted FROM nx2_records WHERE id=? AND owner=? AND kind=?',[data.dependency,owner,'lo.tasks'])).rows[0];assert(dep&&!dep.deleted&&JSON.parse(dep.data).status==='Completed','Complete the linked prerequisite first',409);}
        if(old.status==='Completed'&&data.status==='Completed')data.completed=old.completed||data.completed;
        const stamp=now(),result=await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1,deleted=? WHERE id=? AND owner=? AND revision=?',[JSON.stringify(data),stamp,deleted,id,owner,row.revision]);assert(result.count===1,'Record changed on another device',409);
        if(completed&&data.recurrence!=='None'){
            const nextId=repeatId(id),existing=(await tx.query('SELECT id FROM nx2_records WHERE id=?',[nextId])).rows[0];
            if(!existing){
                const count=await tx.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?',[owner]);assert(Number(count.rows[0].n)<5000,'Record quota reached; recurring task not completed',409);
                const due=repeatDate(data.due||data.completed||stamp.slice(0,10),data.recurrence);
                // Keep checklist text; reset checkmarks for the new occurrence.
                const checklist=String(data.checklist||'').replace(/^(\s*(?:[-*]\s+)?\[)[xX](\])/gm,'$1 $2');
                const next=await checked(tx,owner,'lo.tasks',{...data,status:'Planned',due,start:'',completed:'',checklist},nextId);
                await tx.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0)',[nextId,owner,'lo.tasks',JSON.stringify(next),stamp,stamp]);
            }
        }
    });
}
async function withDefaultGear(db,owner,kind,input){
 if(kind!=='nh.activities'||!input||Object.hasOwn(input,'gearId'))return input;
 const rows=(await db.query("SELECT id,data FROM nx2_records WHERE owner=? AND kind='nh.fitvyn_gear' AND deleted=0 ORDER BY updated DESC,id DESC",[owner])).rows;
 const gear=rows.find(r=>{const g=JSON.parse(r.data);return g.sport===(input.type||'Run')&&g.isDefault===true&&!g.retired});
 return gear?{...input,gearId:gear.id}:input;
}
export async function createRecord(db, owner, kind, input) { const id = uuid(), data = await checked(db, owner, kind, await withDefaultGear(db,owner,kind,input), id), stamp = now(); if(kind==='lo.tasks'&&data.status==='Completed'&&data.dependency){const dep=(await db.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0',[data.dependency,owner,'lo.tasks'])).rows[0];assert(dep&&JSON.parse(dep.data).status==='Completed','Complete the linked prerequisite first',409);} const count = await db.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?', [owner]); assert(Number(count.rows[0].n) < 5000, 'Record quota reached', 409); await db.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0)', [id, owner, kind, JSON.stringify(data), stamp, stamp]); return { id, kind, ...data, created: stamp, updated: stamp, revision: 0, deleted: false }; }
// Set the daily total atomically. Existing multi-entry logs are consolidated only when the user explicitly changes that day.
async function habitCheckin(db,owner,b){
    assert(typeof b.habit==='string'&&typeof b.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(b.date),'Invalid habit or date');
    const date=new Date(b.date+'T00:00:00Z');assert(Number.isFinite(+date)&&date.toISOString().slice(0,10)===b.date,'Invalid date');
    assert(typeof b.value==='number'&&Number.isFinite(b.value)&&b.value>=0&&b.value<=100000,'Invalid amount');
    return db.transaction(async tx=>{
        const h=(await tx.query('SELECT * FROM nx2_records WHERE id=? AND owner=? AND kind=? AND deleted=0'+(tx.dialect==='postgres'?' FOR UPDATE':''),[b.habit,owner,'lo.habits'])).rows[0];assert(h,'Habit not found',404);
        const habit=JSON.parse(h.data),start=habit.starts||h.created.slice(0,10),w=date.getUTCDay();const tz=(await tx.query('SELECT timezone FROM nx2_users WHERE id=?',[owner])).rows[0]?.timezone||'UTC';let localToday;try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());localToday=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');}catch{localToday=now().slice(0,10);}
        assert(b.date>=start&&b.date<=localToday&&!habit.paused&&!habit.archived,'Choose a scheduled day no later than today');
        assert(habit.frequency==='Daily'||habit.frequency==='Weekdays'&&w!==0&&w!==6||habit.frequency==='Weekly'&&new Date(start+'T00:00:00Z').getUTCDay()===w||habit.frequency==='Custom'&&String(habit.days||'').split(',').map(x=>x.trim().toLowerCase()).includes(['sun','mon','tue','wed','thu','fri','sat'][w]),'Habit not scheduled for this day');
        const rows=(await tx.query('SELECT * FROM nx2_records WHERE owner=? AND kind=? AND deleted=0',[owner,'lo.habitlogs'])).rows.filter(r=>{const d=JSON.parse(r.data);return d.habit===h.id&&d.date===b.date;});
        const data=await checked(tx,owner,'lo.habitlogs',{title:habit.title,habit:h.id,date:b.date,value:b.value},rows[0]?.id||'');const stamp=now();
        if(rows.length){await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1 WHERE id=? AND owner=?',[JSON.stringify(data),stamp,rows[0].id,owner]);for(const r of rows.slice(1))await tx.query('UPDATE nx2_records SET deleted=1,updated=?,revision=revision+1 WHERE id=? AND owner=?',[stamp,r.id,owner]);}
        else {const count=await tx.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?',[owner]);assert(Number(count.rows[0].n)<5000,'Record quota reached',409);await tx.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0)',[uuid(),owner,'lo.habitlogs',JSON.stringify(data),stamp,stamp]);}
        return {ok:true};
    });
}
// A timer session can be safely retried after network failure or from another tab.
async function saveFocusSession(db,owner,b,kind='lo.focus'){
    assert(typeof b.sessionId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(b.sessionId),'Invalid focus session ID');
    const hash=digest((kind==='lo.focus'?'nova-focus-v1:':kind==='nh.workouts'?'nova-camera-v1:':'nova-activity-v1:')+owner+':'+b.sessionId.toLowerCase()).slice(0,32),id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20)].join('-');
    return db.transaction(async tx=>{
        const user=(await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner])).rows[0];assert(user,'Account not found',404);
        const existing=(await tx.query('SELECT * FROM nx2_records WHERE id=? AND owner=? AND kind=?',[id,owner,kind])).rows[0];if(existing){assert(!existing.deleted,'This session was moved to trash',409);return parseRow(existing);}
        const data=await checked(tx,owner,kind,await withDefaultGear(tx,owner,kind,b.data),id),stamp=now();if(kind==='nh.activities'){const pts=routePoints(data.route);assert(data.source==='GPS'&&pts.length>=2,'GPS activity required');data.distance=routeStats(pts).distance;assert(data.distance>0&&data.distance<=1000,'Invalid GPS distance');}
        if(kind==='nh.workouts')assert(data.source==='Camera'&&data.reps>0&&data.sets===1&&!data.setDetails,'Camera repetition session required');
        const count=await tx.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?',[owner]);assert(Number(count.rows[0].n)<5000,'Record quota reached',409);
        await tx.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0)',[id,owner,kind,JSON.stringify(data),stamp,stamp]);
        if(kind==='nh.activities' && b.privateOnly!==true){
            const profile=(await tx.query('SELECT visibility FROM nh_athlete_profiles WHERE owner=?',[owner])).rows[0]?.visibility||'Public';
            const pref=await effectiveHealthPrivacy(tx,owner);
            const rank={'Only Me':0,Followers:1,Public:2}; const audience=[profile,pref.activity_visibility,data.visibility].filter(v=>Object.hasOwn(rank,v)).sort((a,b)=>rank[a]-rank[b])[0]||'Only Me';
            await tx.query('INSERT INTO nh_social_posts(id,owner,body,visibility,activity_id,created) VALUES(?,?,?,?,?,?)',[id,owner,data.title,audience,id,stamp]);
            await tx.query('INSERT INTO nh_social_post_content(post,share_route) VALUES(?,?)',[id,data.mapHidden?0:1]);
            await tx.query('INSERT INTO nh_automatic_posts(post) VALUES(?)',[id]);
        }
        return {id,kind,...data,created:stamp,updated:stamp,revision:0,deleted:false};
    });
}
// Serialize finance mutations by owner, so imports, duplicate checks and recurring posts cannot race.
async function financeLock(tx,owner){assert((await tx.query('SELECT id FROM nx2_users WHERE id=?'+(tx.dialect==='postgres'?' FOR UPDATE':''),[owner])).rows.length,'Account not found',404);}
async function financeRows(tx,owner,kind,includeDeleted=false){return (await tx.query('SELECT * FROM nx2_records WHERE owner=? AND kind=?'+(includeDeleted?'':' AND deleted=0'),[owner,kind])).rows.map(parseRow);}
async function syncBudgetAlerts(tx,owner){
    const zone=(await tx.query('SELECT timezone FROM nx2_users WHERE id=?',[owner])).rows[0]?.timezone||'UTC',clock=wallTime(new Date(),zone),day=clock.slice(0,10),txs=await financeRows(tx,owner,'nf.transactions');
    for(const b of (await financeRows(tx,owner,'nf.budgets')).filter(b=>b.alerts)){
        const status=budgetStatus(b,txs,day);if(!status.warning)continue;
        const h=digest('finance-budget-alert:'+owner+':'+b.id+':'+status.start).slice(0,32),id=[h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
        if((await tx.query('SELECT id FROM nx2_records WHERE id=?',[id])).rows.length)continue;
        if(Number((await tx.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?',[owner])).rows[0].n)>=5000)break;
        const data=await checked(tx,owner,'lo.reminders',{title:'Budget warning: '+b.title.slice(0,150),due:clock.slice(0,16),repeat:'None',alertType:'Reminder',timezone:zone},id),stamp=now();
        await tx.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0) ON CONFLICT DO NOTHING',[id,owner,'lo.reminders',JSON.stringify(data),stamp,stamp]);
    }
}
export async function importFinance(db,owner,rows){assert(Array.isArray(rows)&&rows.length>=1&&rows.length<=100,'Import 1–100 transactions');return db.transaction(async tx=>{await financeLock(tx,owner);const known=new Set((await financeRows(tx,owner,'nf.transactions',true)).map(transactionKey));let added=0,skipped=0;for(const input of rows){assert(input&&typeof input==='object'&&!Array.isArray(input),'Invalid import row');const data=await checked(tx,owner,'nf.transactions',{...input,payment:'',receipt:''},'');const key=transactionKey(data);if(known.has(key)){skipped++;continue;}await createRecord(tx,owner,'nf.transactions',data);known.add(key);added++;}await syncBudgetAlerts(tx,owner);return {added,skipped};});}
export async function postRecurring(db,owner,b){return db.transaction(async tx=>{await financeLock(tx,owner);const rule=(await financeRows(tx,owner,'nf.recurring')).find(r=>r.id===b.id);assert(rule,'Template not found',404);assert(rule.revision===b.revision,'Template changed; refresh',409);assert(!rule.paused,'Template is paused');const zone=(await tx.query('SELECT timezone FROM nx2_users WHERE id=?',[owner])).rows[0]?.timezone||'UTC';assert(rule.nextDue<=wallTime(new Date(),zone).slice(0,10),'Occurrence is not due');const created=await createRecord(tx,owner,'nf.transactions',{...rule,date:rule.nextDue});const nextDue=nextRecurringDay(rule.nextDue,rule.repeat);const {title,type,amount,repeat,account,destination,category,notes,paused}=rule;const data=await checked(tx,owner,'nf.recurring',{title,type,amount,repeat,account,destination,category,notes,paused,nextDue},rule.id);await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1 WHERE id=? AND owner=?',[JSON.stringify(data),now(),rule.id,owner]);await syncBudgetAlerts(tx,owner);return {created,nextDue};});}
// Planning actions are owner-serialized, revision checked, and logged in the same transaction.
export async function financePlanAction(db,owner,b){return db.transaction(async tx=>{
    await financeLock(tx,owner);const allowed={deposit:'nf.savings',withdraw:'nf.savings',payBill:'nf.bills',repay:'nf.debts',valuation:'nf.investments',remind:'nf.bills'};assert(Object.hasOwn(allowed,b.action),'Unknown planning action');
    const kind=allowed[b.action],r=(await financeRows(tx,owner,kind)).find(x=>x.id===b.id);assert(r,'Planning record not found',404);assert(r.revision===b.revision,'Record changed; refresh',409);
    const zone=(await tx.query('SELECT timezone FROM nx2_users WHERE id=?',[owner])).rows[0]?.timezone||'UTC',day=wallTime(new Date(),zone).slice(0,10);
    const reminderId=()=>{const h=digest('finance-bill-reminder:'+owner+':'+r.id+':'+r.due).slice(0,32);return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');};
    if(b.action==='remind'){assert(!r.paid&&!r.paused,'Bill is paid or paused');const time=b.time||'09:00';assert(/^([01]\d|2[0-3]):[0-5]\d$/.test(time),'Invalid reminder time');const id=reminderId(),existing=(await tx.query('SELECT id FROM nx2_records WHERE id=? AND owner=?',[id,owner])).rows[0];if(existing)return {already:true};assert(Number((await tx.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?',[owner])).rows[0].n)<5000,'Record quota reached',409);const data=await checked(tx,owner,'lo.reminders',{title:'Bill due: '+r.title.slice(0,145),due:r.due+'T'+time,repeat:'None',timezone:zone,alertType:'Reminder'},id),stamp=now();await tx.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0)',[id,owner,'lo.reminders',JSON.stringify(data),stamp,stamp]);return {already:false};}
    const date=b.date||day;assert(validDay(date)&&date<=day,'Choose a valid date no later than today');let next={...r},log={title:r.title,parent:r.id,date,amount:0,interest:0,before:0,after:0,occurrence:'',transaction:''};let ledger=null;
    if(b.action==='deposit'||b.action==='withdraw'){assert(!r.archived,'Restore this savings goal first');assert(validAmount(b.amount),'Invalid savings amount');const after=rupees(paise(r.saved)+(b.action==='deposit'?1:-1)*paise(b.amount));assert(moneyValue(after),'Withdrawal exceeds saved amount or limit');next.saved=after;Object.assign(log,{action:b.action==='deposit'?'Savings deposit':'Savings withdrawal',amount:b.amount,before:r.saved,after});}
    if(b.action==='payBill'){assert(!r.paid&&!r.paused,'Bill is paid or paused');Object.assign(log,{action:'Bill paid',amount:r.amount,occurrence:r.due});if(r.repeat==='None')next.paid=true;else{next.due=advanceBill(r.due,r.repeat,r.anchor||Number(r.due.slice(8)));next.paid=false;}if(b.account)ledger={title:r.title,type:'Expense',amount:r.amount,date,account:b.account,category:r.category||'Utilities',notes:'Manually recorded bill payment'};const rr=(await tx.query('SELECT data FROM nx2_records WHERE id=? AND owner=? AND deleted=0',[reminderId(),owner])).rows[0];if(rr){const data=JSON.parse(rr.data);data.done=true;await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1 WHERE id=? AND owner=?',[JSON.stringify(data),now(),reminderId(),owner]);}}
    if(b.action==='repay'){assert(validAmount(b.amount)&&b.amount<=r.outstanding,'Principal repayment exceeds outstanding debt');const interest=b.interest??0;assert(moneyValue(interest)&&moneyValue(rupees(paise(b.amount)+paise(interest))),'Invalid interest or total');next.outstanding=rupees(paise(r.outstanding)-paise(b.amount));Object.assign(log,{action:'Debt repayment',amount:b.amount,interest,before:r.outstanding,after:next.outstanding});if(b.account)ledger={title:'Debt repayment: '+r.title.slice(0,150),type:'Expense',amount:rupees(paise(b.amount)+paise(interest)),date,account:b.account,category:'Debt repayment',notes:'Principal and interest cash outflow; manually recorded'};}
    if(b.action==='valuation'){assert(moneyValue(b.amount),'Invalid asset valuation');next.value=b.amount;next.date=date;Object.assign(log,{action:'Valuation',amount:b.amount,before:r.value,after:b.amount});}
    const data=await checked(tx,owner,kind,next,r.id);if(ledger){const t=await createRecord(tx,owner,'nf.transactions',ledger);log.transaction=t.id;}const history=await createRecord(tx,owner,'nf.planlogs',log);const changed=await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1 WHERE id=? AND owner=? AND revision=?',[JSON.stringify(data),now(),r.id,owner,r.revision]);assert(changed.count===1,'Record changed; refresh',409);await syncBudgetAlerts(tx,owner);return {history,transaction:log.transaction};
});}
async function protectAccount(tx,owner,id){for(const kind of ['nf.transactions','nf.recurring'])assert(!(await financeRows(tx,owner,kind)).some(t=>t.account===id||t.destination===id),'Account has linked transactions or templates. Archive it instead.',409);}
async function patchFinance(db,owner,id,b){return db.transaction(async tx=>{await financeLock(tx,owner);const row=(await tx.query('SELECT * FROM nx2_records WHERE id=? AND owner=?',[id,owner])).rows[0];assert(row,'Record not found',404);assert(b.revision===row.revision,'Record changed on another device. Refresh.',409);const deleted=b.deleted===undefined?row.deleted:b.deleted===true?1:0;if(row.kind==='nf.accounts'&&deleted)await protectAccount(tx,owner,id);const data=b.data||!deleted&&row.deleted?await checked(tx,owner,row.kind,b.data||JSON.parse(row.data),id):JSON.parse(row.data);const result=await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1,deleted=? WHERE id=? AND owner=? AND revision=?',[JSON.stringify(data),now(),deleted,id,owner,row.revision]);assert(result.count===1,'Record changed on another device',409);if(row.kind.startsWith('nf.'))await syncBudgetAlerts(tx,owner);});}
async function patchPayment(db,owner,id,b){return db.transaction(async tx=>{
    await financeLock(tx,owner);const row=(await tx.query('SELECT * FROM nx2_records WHERE id=? AND owner=? AND kind=?',[id,owner,'np.records'])).rows[0];assert(row,'Payment not found',404);assert(b.revision===row.revision,'Record changed on another device. Refresh.',409);const old=JSON.parse(row.data),data=(b.data||(row.deleted&&b.deleted===false))?await checked(tx,owner,'np.records',b.data||old,id):old;const deleted=b.deleted===undefined?row.deleted:b.deleted===true?1:0;
    if((await financeRows(tx,owner,'nf.transactions')).some(t=>t.payment===id))assert(!deleted&&old.amount===data.amount&&old.date===data.date&&old.direction===data.direction,'Remove the linked Finance transaction before changing amount, date or direction, or deleting this record.',409);
    const result=await tx.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1,deleted=? WHERE id=? AND owner=? AND revision=?',[JSON.stringify(data),now(),deleted,id,owner,row.revision]);assert(result.count===1,'Record changed on another device',409);
});}
async function questCheckin(db,owner,b){return db.transaction(async tx=>{await financeLock(tx,owner);const q=(await financeRows(tx,owner,'nh.quests')).find(x=>x.id===b.id);assert(q,'Quest not found',404);const zone=(await tx.query('SELECT timezone FROM nx2_users WHERE id=?',[owner])).rows[0]?.timezone||'UTC';const day=wallTime(new Date(),zone).slice(0,10);assert(b.date===day,'Refresh for current account date');assert(typeof b.recovered==='boolean','Confirm recovery status');const logs=await financeRows(tx,owner,'nh.questlogs');const v=questSummary(q,logs,day,await financeRows(tx,owner,'nh.activities'),await financeRows(tx,owner,'nh.workouts'));if(v.log)return v.log;assert(!v.rest,'Quest is inactive or a recovery day');assert(v.actual>=v.target,'Complete the recorded activity before check-in');return createRecord(tx,owner,'nh.questlogs',{title:q.title,quest:q.id,date:day,target:v.target,actual:v.actual,recovered:b.recovered});});}
async function scheduleTraining(db,owner,b){assert(Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=7,'Schedule one to seven sessions');return db.transaction(async tx=>{await financeLock(tx,owner);const keys=new Set((await financeRows(tx,owner,'nh.training')).map(trainingKey));let added=0,skipped=0;for(const row of b.rows){const data=await checked(tx,owner,'nh.training',{...row,done:false},'');assert(data.minutes>0&&data.minutes<=180,'Training duration must be 1–180 minutes');const key=trainingKey(data);if(keys.has(key)){skipped++;continue;}await createRecord(tx,owner,'nh.training',data);keys.add(key);added++;}return {added,skipped};});}
// Learn mobile has a least-data endpoint: no Finance, Health, journal, or unrelated
// Life OS records cross the network. Existing generic web APIs remain unchanged.
async function learnSnapshot(db,owner){
    const records=(await db.query("SELECT * FROM nx2_records WHERE owner=? AND kind LIKE 'nl.%' AND deleted=0 ORDER BY updated DESC LIMIT 5000",[owner])).rows.map(parseRow).filter(r=>Object.hasOwn(learn,r.kind));
    const wanted=new Set(records.filter(r=>r.kind==='nl.assignments'&&r.task).map(r=>r.task));
    // Only linked task ID + status are exposed. No task titles or task body.
    const linkedTasks=wanted.size?(await db.query("SELECT id,data FROM nx2_records WHERE owner=? AND kind='lo.tasks' AND deleted=0",[owner])).rows.filter(t=>wanted.has(t.id)).map(t=>({id:t.id,status:JSON.parse(t.data).status||'Planned'})):[];
    return {records,schemas:learn,linkedTasks};
}
async function saveLearnPractice(db,owner,b){
    assert(typeof b.sessionId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(b.sessionId),'Invalid practice session ID');
    const hash=digest('veylqon-learn-practice-v1:'+owner+':'+b.sessionId.toLowerCase()).slice(0,32),id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20)].join('-');
    return db.transaction(async tx=>{
        await financeLock(tx,owner);
        const existing=(await tx.query('SELECT * FROM nx2_records WHERE id=? AND owner=? AND kind=?',[id,owner,'nl.results'])).rows[0];
        if(existing){assert(!existing.deleted,'This practice result was moved to trash',409);return parseRow(existing);}
        const data=await checked(tx,owner,'nl.results',b.data,id),stamp=now();
        const count=await tx.query('SELECT COUNT(*) AS n FROM nx2_records WHERE owner=?',[owner]);
        assert(Number(count.rows[0].n)<5000,'Record quota reached',409);
        await tx.query('INSERT INTO nx2_records(id,owner,kind,data,created,updated,revision,deleted) VALUES(?,?,?,?,?,?,0,0)',[id,owner,'nl.results',JSON.stringify(data),stamp,stamp]);
        return {id,kind:'nl.results',...data,created:stamp,updated:stamp,revision:0,deleted:false};
    });
}
export async function recordsRoutes(ctx) {
    const { db, user, path, method, body, send } = ctx;
    if(path==='/api/learn/records'&&method==='GET')return send(await learnSnapshot(db,user.id));
    if(path==='/api/learn/records'&&method==='POST'){
        const b=await body();assert(typeof b.kind==='string'&&Object.hasOwn(learn,b.kind)&&b.kind!=='nl.results','Unknown Learn collection',404);
        return send(await createRecord(db,user.id,b.kind,b.data),201);
    }
    if(path==='/api/learn/practice-session'&&method==='POST')return send(await saveLearnPractice(db,user.id,await body()));
    const learnMatch=path.match(/^\/api\/learn\/records\/([a-f0-9-]+)$/);
    if(learnMatch&&method==='PATCH'){
        const row=(await db.query('SELECT * FROM nx2_records WHERE id=? AND owner=?',[learnMatch[1],user.id])).rows[0];
        assert(row&&Object.hasOwn(learn,row.kind)&&!row.deleted,'Learn record not found',404);
        const b=await body();assert(b.revision===row.revision,'Record changed on another device. Refresh.',409);
        if(row.kind==='nl.results')assert(!b.data&&b.deleted===true,'Practice results are read-only',403);
        const old=JSON.parse(row.data),data=b.data?await checked(db,user.id,row.kind,b.data,row.id):old;
        // Linked Life OS task stays authoritative. The web assignment UI manages both.
        if(row.kind==='nl.assignments'&&old.task){assert(data.task===old.task&&data.done===old.done,'Manage linked task completion in Life OS or on web',409);}
        const deleted=b.deleted===true?1:0,result=await db.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1,deleted=? WHERE id=? AND owner=? AND revision=?',[JSON.stringify(data),now(),deleted,row.id,user.id,row.revision]);
        assert(result.count===1,'Record changed on another device. Refresh.',409);return send({ok:true});
    }
    if(path==='/api/finance/planning'&&method==='POST')return send(await financePlanAction(db,user.id,await body()));
    if(path==='/api/finance/import'&&method==='POST')return send(await importFinance(db,user.id,(await body()).rows));
    if(path==='/api/finance/post-recurring'&&method==='POST')return send(await postRecurring(db,user.id,await body()));
    if(path==='/api/health/quest-checkin'&&method==='POST')return send(await questCheckin(db,user.id,await body()));
    if(path==='/api/health/schedule'&&method==='POST')return send(await scheduleTraining(db,user.id,await body()));
    if(path==='/api/health/camera-session'&&method==='POST')return send(await saveFocusSession(db,user.id,await body(),'nh.workouts'));
    if(path==='/api/health/activity-session'&&method==='POST')return send(await saveFocusSession(db,user.id,await body(),'nh.activities'));
    if(path==='/api/life/focus-session'&&method==='POST')return send(await saveFocusSession(db,user.id,await body()));
    if(path==='/api/life/habit-checkin'&&method==='POST')return send(await habitCheckin(db,user.id,await body()));
    if (path === '/api/schemas' && method === 'GET')
        return send(schemas);
    if (path === '/api/records' && method === 'GET')
        return send(await listRecords(db, user.id));
    if (path === '/api/records' && method === 'POST') {
        const b = await body();
        assert(b.kind!=='nh.questlogs','Quest history is generated by check-ins',403);
        assert(b.kind!=='nf.planlogs','Planning history is generated by recorded actions',403);
        if(b.kind==='nh.activities')return send(await db.transaction(async tx=>{await financeLock(tx,user.id);return createRecord(tx,user.id,b.kind,b.data)}),201);
        if(typeof b.kind==='string'&&(b.kind.startsWith('nf.')||b.kind.startsWith('np.')||['ns.cart','ns.wishlist'].includes(b.kind)))return send(await db.transaction(async tx=>{await financeLock(tx,user.id);const r=await createRecord(tx,user.id,b.kind,b.data);if(b.kind.startsWith('nf.'))await syncBudgetAlerts(tx,user.id);return r;}),201);
        return send(await createRecord(db, user.id, b.kind, b.data), 201);
    }
    const history = path.match(/^\/api\/records\/([a-f0-9-]+)\/history$/);
    if (history && method === 'GET') {
        return send((await db.query('SELECT id,body,created FROM nx2_note_versions WHERE record_id=? AND owner=? ORDER BY created DESC LIMIT 20', [history[1], user.id])).rows);
    }
    const match = path.match(/^\/api\/records\/([a-f0-9-]+)$/);
    if (!match)
        return;
    const id = match[1], row = (await db.query('SELECT * FROM nx2_records WHERE id=? AND owner=?', [id, user.id])).rows[0];
    assert(row, 'Record not found', 404);
    assert(row.kind!=='nf.planlogs','Planning history is read-only',403);
    if (method === 'PATCH') {
        const b = await body();
        if(row.kind==='nh.questlogs')assert(!b.data&&b.deleted===true,'Quest history cannot be edited or restored',403);
        if(row.kind==='np.records'){await patchPayment(db,user.id,id,b);return send({ok:true});}
        if(row.kind.startsWith('nf.')||row.kind.startsWith('np.')||['ns.cart','ns.wishlist'].includes(row.kind)){await patchFinance(db,user.id,id,b);return send({ok:true});}
        if(row.kind==='lo.tasks'){await patchTask(db,user.id,id,b);return send({ok:true});}
        assert(b.revision === row.revision, 'Record changed on another device. Refresh.', 409);
        const data = b.data ? await checked(db, user.id, row.kind, b.data, id) : JSON.parse(row.data);
        const deleted = b.deleted === undefined ? row.deleted : b.deleted === true ? 1 : 0;
        const result = await db.query('UPDATE nx2_records SET data=?,updated=?,revision=revision+1,deleted=? WHERE id=? AND owner=? AND revision=?', [JSON.stringify(data), now(), deleted, id, user.id, row.revision]);
        assert(result.count === 1, 'Record changed on another device', 409);
        if (row.kind === 'lo.notes' && b.data && JSON.parse(row.data).body !== data.body) {
            await db.query('INSERT INTO nx2_note_versions(id,record_id,owner,body,created) VALUES(?,?,?,?,?)', [uuid(), id, user.id, JSON.parse(row.data).body, now()]);
            const versions = await db.query('SELECT id FROM nx2_note_versions WHERE record_id=? ORDER BY created DESC LIMIT 100', [id]);
            for (const old of versions.rows.slice(20))
                await db.query('DELETE FROM nx2_note_versions WHERE id=?', [old.id]);
        }
        return send({ ok: true });
    }
    if (method === 'DELETE') {
        assert(row.deleted === 1, 'Move record to trash first', 409);
        await db.query('DELETE FROM nx2_records WHERE id=? AND owner=?', [id, user.id]);
        return send({ ok: true });
    }
}
