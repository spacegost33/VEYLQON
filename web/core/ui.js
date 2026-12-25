export const $ = (s, p = document) => p.querySelector(s);
export function el(tag, attrs = {}, ...children) { const node = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null)
        continue;
    if (k === 'class')
        node.className = v;
    else if (k === 'style')
        Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function')
        node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'required' || k === 'muted' || k === 'autoplay' || k === 'playsInline')
        node[k] = !!v;
    else if (k === 'value')
        node.value = v;
    else
        node.setAttribute(k, String(v));
} const append = x => { if (x === null || x === undefined || x === false)
    return; if (Array.isArray(x))
    x.forEach(append);
else
    node.append(x instanceof Node ? x : document.createTextNode(String(x))); }; children.forEach(append); return node; }
export const box = (...x) => el('div', { class: 'stack' }, ...x), row = (...x) => el('div', { class: 'row' }, ...x), card = (...x) => el('section', { class: 'card' }, ...x), grid = (...x) => el('div', { class: 'grid' }, ...x), muted = x => el('small', {}, x), h2 = x => el('h2', {}, x), notice = x => el('div', { class: 'notice' }, x), empty = x => el('div', { class: 'empty' }, x), pill = x => el('span', { class: 'pill' }, x);
export function btn(label, fn, style = '') { return el('button', { type: 'button', class: `btn ${style}`, onClick: async (e) => { const b = e.currentTarget; if (b.disabled)
        return; b.disabled = true; try {
        await fn(e);
    }
    catch (err) {
        toast(err.message || String(err), true);
    }
    finally {
        b.disabled = false;
    } } }, label); }
let toastTimer;
export function toast(message, error = false) { const n = $('#toast'); if (!n)
    return; n.textContent = message; n.className = 'show' + (error ? ' error' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => n.className = '', 5000); }
let passwordFieldId=0;
export function input(label, type = 'text', value = '', attrs = {}) {
 const n=el('input',{type,value,...attrs});
 if(type!=='password')return {node:el('label',{class:'field'},el('span',{},label),n),input:n};
 n.type='password';n.id=n.id||'password-field-'+(++passwordFieldId);
 const toggle=el('button',{type:'button',class:'password-toggle','aria-controls':n.id,'aria-pressed':'false','aria-label':'Show '+label},'Show');
 function setShown(shown){n.type=shown?'text':'password';toggle.textContent=shown?'Hide':'Show';toggle.setAttribute('aria-pressed',String(shown));toggle.setAttribute('aria-label',(shown?'Hide ':'Show ')+label)}
 toggle.addEventListener('click',()=>setShown(n.type==='password'));
 n.addEventListener('input',()=>{if(!n.value)setShown(false)});
 const node=el('div',{class:'field password-field'},el('label',{for:n.id},label),el('div',{class:'password-row'},n,toggle));
 return {node,input:n,hidePassword:()=>setShown(false)};
}
export function select(label, options, value) { const n = el('select', {}, options.map(x => typeof x === 'string' ? el('option', { value: x }, x) : el('option', { value: x.value }, x.label))); n.value = value ?? n.options[0]?.value ?? ''; return { node: el('label', { class: 'field' }, el('span', {}, label), n), input: n }; }
export function textarea(label, value = '') { const n = el('textarea', {}, value); return { node: el('label', { class: 'field wide' }, el('span', {}, label), n), input: n }; }
export function metric(label, value, sub) { return el('div', { class: 'metric' }, muted(label), el('strong', {}, value), sub ? muted(sub) : null); }
export const metrics = (...items) => el('div', { class: 'metrics' }, ...items), progress = (v) => el('div', { class: 'progress' }, el('span', { style: { width: `${Math.min(100, Math.max(0, v || 0))}%` } }));
export function page(title, desc, ...children) { return el('div', { class: 'stack' }, el('div', { class: 'page-head' }, box(el('h1', {}, title), el('p', { class: 'lead' }, desc))), ...children); }
export function modal(title, content) { const d = el('dialog', {}, el('div', { class: 'row between' }, h2(title), btn('Close', () => d.close(), 'small')), content); document.body.append(d); d.addEventListener('close', () => d.remove(), { once: true }); d.showModal(); return d; }
export function download(name, data, type = 'application/json') { const u = URL.createObjectURL(new Blob([data], { type })); const a = el('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n || 0);
export const sum = (a, f) => a.reduce((v, x) => v + Number(f(x) || 0), 0);
export function table(headers, rows) { const head = el('thead', {}, el('tr', {}, headers.map(x => el('th', {}, x)))); const body = el('tbody', {}, rows.map(r => el('tr', {}, r.map(x => el('td', {}, x))))); return el('div', { class: 'table-wrap' }, el('table', {}, head, body)); }
export function link(label, href) { try {
    const u = new URL(href, location.origin);
    if (!['http:', 'https:'].includes(u.protocol))
        return muted('Invalid link');
    return el('a', { class: 'btn small', href: u.href, target: '_blank', rel: 'noopener noreferrer' }, label);
}
catch {
    return muted('Invalid link');
} }
export function simpleForm(fields, submit, label = 'Save') { const f = el('form', { class: 'stack' }, el('div', { class: 'form-grid' }, fields.map(x => x.node)), el('button', { class: 'btn primary', type: 'submit' }, label)); f.addEventListener('submit', async (e) => { e.preventDefault(); const b = f.querySelector('button[type=submit]'); b.disabled = true; fields.forEach(x=>x.hidePassword?.()); try {
    await submit();
}
catch (err) {
    toast(err.message || String(err), true);
}
finally {
    b.disabled = false;
} }); return f; }
