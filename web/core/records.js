import { el, box, row, card, btn, muted, modal, toast, empty, pill, progress, today, download, money, link } from './ui.js';
const noticeCourse=()=>el('div',{class:'notice'},'One lesson per line: title | YouTube HTTPS video or playlist URL. Only supported embeds play inside VEYLQON Classroom. For an older manual course, adding a lesson list replaces manual counts with checked lessons.');
export function recordEditor(ctx, kind, existing = null, preset = {}) {
    if(ctx.openService?.(kind))return;
    const schema = ctx.schemas[kind], controls = {};
    if(kind==='lo.reminders'&&(!existing||!existing.timezone)){preset={timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,...preset};if(existing)existing={...existing,timezone:preset.timezone};}
    const fieldEntries = Object.entries(schema.fields);
    const fields = fieldEntries.map(([key, f]) => { let v = existing?.[key] ?? preset[key] ?? f.default ?? (f.type === 'checkbox' ? false : f.type === 'number' ? f.min ?? 0 : f.type === 'date' ? ((kind==='lo.tasks'||kind==='lo.habits'||kind==='lo.goals'||kind.startsWith('nl.')||['nf.savings','nf.debts'].includes(kind))&&!f.required?'':today()) : f.type === 'select' ? f.options[0] : ''); let n; if (f.type === 'select' || f.type === 'ref') {
        const opts = f.type === 'select' ? f.options.map(x => [x, x]) : [['', '— None —'], ...(f.ref === 'cloud.files' ? ctx.files.filter(x => x.owned).map(x => [x.id, x.name]) : ctx.get(f.ref).filter(x => x.id !== existing?.id && (f.ref!=='nf.accounts'||!x.archived||x.id===v)).map(x => [x.id, x.title]))];
        if (f.type === 'ref' && v && !opts.some(x => x[0] === v))
            opts.push([v, 'Previously linked (unavailable)']);
        n = el('select', { required: !!f.required }, opts.map(x => el('option', { value: x[0] }, x[1])));
        n.value = v;
    }
    else if (f.type === 'textarea')
        n = el('textarea', { required: !!f.required, maxlength: f.max ?? 30000 }, v);
    else
        n = el('input', { type: f.type, value: f.type === 'checkbox' ? 'on' : v, checked: f.type === 'checkbox' ? v : undefined, required: !!f.required, min: f.type === 'number' ? f.min ?? 0 : undefined, max: f.type === 'number' ? f.max ?? 1e9 : undefined, step: f.type === 'number' ? f.integer ? '1' : 'any' : undefined, maxlength: f.type === 'text' ? f.max ?? 300 : undefined }); controls[key] = n; return el('label', { class: `${(kind==='na.preferences'&&key==='accent'||kind==='np.splits'&&['settled','settledIndices'].includes(key))?'hidden-field ':''}field ${f.type === 'textarea' ? 'wide' : ''} ${f.type === 'checkbox' ? 'check-field' : ''}` }, el('span', {}, f.label), n); });
    let fieldLayout=el('div',{class:'form-grid'},fields);
    if(kind==='lo.tasks'){
        const basic=['title','due','priority','description'];
        const byKey=Object.fromEntries(fieldEntries.map(([key],i)=>[key,fields[i]]));
        // Completion is maintained by the server, not an editable date field.
        fieldLayout=box(el('div',{class:'form-grid'},...basic.map(k=>byKey[k])),el('details',{class:'task-advanced'},el('summary',{},'More options · checklist, repeat, project & links'),el('div',{class:'form-grid'},...fieldEntries.filter(([k])=>!basic.includes(k)&&k!=='completed').map(([k])=>byKey[k]))));
    }
    if(kind==='nl.courses'){
        const keys=['title','source','subject','level','language','lessonLines','description','notes','link','certificate'];const byKey=Object.fromEntries(fieldEntries.map(([key],i)=>[key,fields[i]]));
        fieldLayout=box(noticeCourse(),el('div',{class:'form-grid'},...keys.map(k=>byKey[k])),el('details',{class:'task-advanced'},el('summary',{},'Manual progress for older courses without videos'),el('div',{class:'form-grid'},byKey.total,byKey.completed)));
    }
    if(['nf.transactions','nf.recurring','nf.budgets'].includes(kind)){
        const byKey=Object.fromEntries(fieldEntries.map(([k],i)=>[k,fields[i]]));
        const cats=[...new Set(['General','Food','Transport','Housing','Education','Health','Shopping','Utilities','Entertainment','Salary','Business','Freelance','Gift',...ctx.get('nf.categories').map(x=>x.title)])];
        const listId='finance-categories-'+Math.random().toString(36).slice(2);controls.category.setAttribute('list',listId);const hints=el('datalist',{id:listId},cats.map(x=>el('option',{value:x})));
        if(kind==='nf.budgets')fieldLayout=box(fieldLayout,hints);else{
            const basic=['title','type','amount',kind==='nf.transactions'?'date':'nextDue','account','destination','category'];
            const more=fieldEntries.filter(([k])=>!basic.includes(k)&&k!=='payment').map(([k])=>byKey[k]);
            fieldLayout=box(el('div',{class:'form-grid'},...basic.map(k=>byKey[k])),hints,el('details',{class:'task-advanced'},el('summary',{},'Additional details'),el('div',{class:'form-grid'},more)),existing?.payment||preset.payment?muted('Linked manual VEYLQON Pay record; amount, direction and date must match.'):null);
            const toggle=()=>{byKey.destination.style.display=controls.type.value==='Transfer'?'':'none';};controls.type.onchange=toggle;toggle();
        }
    }
    if(kind==='nf.debts'&&!existing){controls.principal.oninput=()=>{if(!controls.outstanding.dataset?.edited)controls.outstanding.value=controls.principal.value;};controls.outstanding.oninput=()=>{controls.outstanding.dataset.edited='1';};}
    if(kind==='nh.workouts'){fieldLayout=box(el('div',{class:'notice'},'Reps means total repetitions for this record. Optionally enter individual sets as reps | weight kg, one per line. Individual sets override total reps, sets and load.'),fieldLayout);}
    if(kind==='lo.journal'){
        const basic=['title','date','mood','energy','body'];const byKey=Object.fromEntries(fieldEntries.map(([key],i)=>[key,fields[i]]));
        fieldLayout=el('div',{class:'stack journal-editor'},el('div',{class:'form-grid'},...basic.map(k=>byKey[k])),el('details',{class:'task-advanced'},el('summary',{},'Optional reflection · gratitude, lessons, achievements & attachments'),el('div',{class:'form-grid'},...fieldEntries.filter(([k])=>!basic.includes(k)).map(([k])=>byKey[k]))));
        controls.date.max=today();
    }
    const form = el('form', {}, fieldLayout, el('button', { type: 'submit', class: 'btn primary' }, existing ? 'Save changes' : 'Create'));
    const dialog = modal(`${existing ? 'Edit' : 'New'} · ${schema.label}`, form);
    form.addEventListener('submit', async (e) => { e.preventDefault(); const save = form.querySelector('button[type=submit]'); save.disabled = true; try {
        const data = Object.fromEntries(Object.entries(controls).map(([k, n]) => [k, schema.fields[k].type === 'checkbox' ? n.checked : schema.fields[k].type === 'number' ? Number(n.value) : n.value]));
        if(kind==='lo.tasks'&&data.status==='Completed'&&existing?.status!=='Completed')data.completed=today();
        if (existing)
            await ctx.update(existing, data);
        else
            await ctx.create(kind, data);
        dialog.close();
        toast('Saved');
        await ctx.refresh();
    }
    catch (err) {
        toast(err.message, true);
    }
    finally {
        save.disabled = false;
    } });
    return dialog;
}
export function info(ctx, kind, r) { const schema = ctx.schemas[kind]; return Object.entries(schema.fields).filter(([k]) => k !== 'title' && r[k] !== '' && r[k] !== false && r[k] !== 0).slice(0, 9).map(([k, f]) => { let v = r[k]; if (f.type === 'ref') {
    v = f.ref === 'cloud.files' ? ctx.files.find(x => x.id === v)?.name : ctx.records.find(x => x.id === v)?.title;
    v = v || 'Unavailable';
} if (f.type === 'checkbox')
    v = 'Yes'; if (f.type === 'url')
    return link(f.label, r[k]); if (f.type === 'textarea')
    return el('p', { class: 'pre' }, `${f.label}: ${String(v).slice(0, 600)}`); return pill(`${f.label}: ${v}`); }); }
export function recordList(ctx, kind, opts = {}) { const schema = ctx.schemas[kind], query = el('input', { placeholder: 'Search records…', class: 'search', 'aria-label': 'Search records' }), list = box(), order = el('select', { 'aria-label': 'Sort' }, el('option', { value: 'new' }, 'Recently updated'), el('option', { value: 'title' }, 'Title A–Z'), el('option', { value: 'old' }, 'Oldest first')); function paint() { const q = query.value.toLowerCase(); let data = ctx.get(kind).filter(x => (!opts.filter || opts.filter(x)) && JSON.stringify(x).toLowerCase().includes(q)); if (order.value === 'title')
    data.sort((a, b) => a.title.localeCompare(b.title)); if (order.value === 'old')
    data.reverse(); list.replaceChildren(...(data.length ? data.map(r => el('article', { class: 'record' }, el('div', { class: 'row between' }, el('div', { class: 'record-title' }, r.title), row(...(opts.actions?.(r) || []), btn('Edit', () => recordEditor(ctx, kind, r), 'small'), btn('Trash', async () => { if (confirm('Move to trash?')) {
    await ctx.trash(r);
    await ctx.refresh();
} }, 'small danger'))), el('div', { class: 'row' }, info(ctx, kind, r)), opts.detail?.(r))) : [empty('No records yet. Create one to get started.')])); } query.oninput = order.onchange = paint; paint(); return card(el('div', { class: 'row between' }, el('h2', {}, schema.label), btn('+ New', () => recordEditor(ctx, kind, null, opts.preset), 'primary')), schema.description ? muted(schema.description) : null, row(query, el('div', { style: { maxWidth: '180px' } }, order), btn('Export JSON', () => download(kind + '.json', JSON.stringify(ctx.get(kind), null, 2)), 'small')), list); }
