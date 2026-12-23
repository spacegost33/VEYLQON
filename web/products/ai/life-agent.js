import { el, box, row, card, btn, h2, muted, select, textarea, pill } from '../../core/ui.js';
import { recordEditor } from '../../core/records.js';

export function lifeAgent(c,preset='',airOnly=false) {
    const provider = select(airOnly?'VEYLQON model':'External provider', []);
    const prompt = textarea('What should Life OS capture?',String(preset).slice(0,1000));
    prompt.input.setAttribute('maxlength', '1000');
    prompt.input.setAttribute('placeholder', 'Remind me to review my notes tomorrow at 7 pm');
    const consent = el('input', {type:'checkbox'});
    const status = el('p', {role:'status', 'aria-live':'polite'}, 'Checking for configured providers…');
    const stage = box();
    let active = true, configured = [];
    c.cleanup?.(() => { active = false; });
    async function draft() {
        const request = prompt.input.value.trim();
        if (!consent.checked) throw Error('Confirm provider consent first.');
        if (!request || request.length > 1000) throw Error('Enter a request of 1–1,000 characters.');
        if (!configured.includes(provider.input.value)) throw Error('Select a configured provider.');
        stage.replaceChildren();
        status.textContent = 'Drafting…';
        provider.input.disabled = prompt.input.disabled = consent.disabled = true;
        try {
            const result = await c.api('/api/ai/life-draft', 'POST', {provider:provider.input.value, prompt:request, consent:true});
            if (!active) return;
            if (result.question) {
                status.textContent = result.question + ' Edit the request above and draft again.';
                return;
            }
            if (!['lo.tasks','lo.reminders'].includes(result.kind) || !result.data) throw Error('No supported draft was returned.');
            const {kind, data} = result;
            const task = kind === 'lo.tasks';
            status.textContent = 'Draft ready. Nothing has been saved.';
            stage.replaceChildren(card(
                row(pill(task?'Task':'Reminder'), el('strong', {}, data.title)),
                muted(task ? (data.due?'Due '+data.due:'No deadline')+' · '+data.priority
                    : data.due.replace('T',' ')+' · '+data.timezone+' · '+(data.repeat==='None'?'Does not repeat':data.repeat)),
                row(btn('Review and edit', () => {
                    if (!active) return;
                    recordEditor(c, kind, null, data);
                    stage.replaceChildren();
                    status.textContent = 'Choose Create in the editor to save, or close it to discard.';
                }, 'primary'), btn('Discard draft', () => {
                    stage.replaceChildren();
                    status.textContent = 'Draft discarded. Nothing was saved.';
                }, 'small'))
            ));
        } catch (err) {
            if (active) status.textContent = err.message || 'Could not draft a record.';
        } finally {
            if (active) provider.input.disabled = prompt.input.disabled = consent.disabled = false;
        }
    }
    const submit = btn('Draft in Life OS', draft, 'primary');
    submit.disabled = true;
    provider.input.onchange = () => { consent.checked = false; stage.replaceChildren(); status.textContent = 'Review consent for this provider.'; };
    c.api('/api/ai/providers').then(list => {
        if (!active) return;
        const available = Array.isArray(list) ? list.filter(p => p.available && (p.id!=='veylqon'||p.chatAvailable) && (!airOnly||p.id==='veylqon')) : [];
        configured = available.map(p => p.id);
        provider.input.replaceChildren(...available.map(p => el('option', {value:p.id}, p.id+' · '+p.model)));
        provider.input.value = configured[0] || '';
        submit.disabled = !configured.length;
        status.textContent = configured.length ? 'One task or reminder per draft.' : 'No AI provider is configured on the backend.';
    }).catch(() => { if (active) status.textContent = 'Could not load providers. Refresh to try again.'; });
    return card(h2('Life OS Agent'), muted('Describe one new task or reminder. Review and edit the draft before creating it.'),
        provider.node, prompt.node,
        el('label', {class:'check-field'}, consent, muted('Send this request, your time zone and current local time to the selected provider. No existing records or chat history are sent.')),
        submit, status, stage);
}
