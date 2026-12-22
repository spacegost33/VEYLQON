import { aiModes, conversationMessages } from '../../../web/core/ai-workspace.js';
import { assert } from '../../core/util.js';
import { interpretAir } from './air-intent.js';
import { draftLifeAction } from './life-agent.js';
// OpenAI-compatible chat adapters. Models must be set explicitly by the operator.
const providers = { gemini: ['GEMINI', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'], grok: ['GROK', 'https://api.x.ai/v1/chat/completions'], deepseek: ['DEEPSEEK', 'https://api.deepseek.com/chat/completions'], groq: ['GROQ', 'https://api.groq.com/openai/v1/chat/completions'], openrouter: ['OPENROUTER', 'https://openrouter.ai/api/v1/chat/completions'], openai: ['OPENAI', 'https://api.openai.com/v1/chat/completions'] };
export function configuration() { return Object.entries(providers).map(([id, [prefix]]) => ({ id, available: !!process.env[`${prefix}_API_KEY`] && !!process.env[`${prefix}_MODEL`], model: process.env[`${prefix}_MODEL`] || '' })); }
export default async function ai(ctx) {
    const { path, method, body, send } = ctx;
    if (path === '/api/ai/providers' && method === 'GET')
        return send(configuration());
    if (path === '/api/ai/life-draft' && method === 'POST')
        return send(await draftLifeAction(ctx, completeChat));
    if (path === '/api/ai/air-intent' && method === 'POST')
        return send(await interpretAir(ctx, completeChat));
    if (path === '/api/ai/chat' && method === 'POST') {
        const b = await body();
        assert(b.consent === true, 'Confirm that messages will be sent to the selected external provider');
        assert(typeof b.provider === 'string' && Object.hasOwn(providers, b.provider), 'Unknown AI provider');
        const [prefix, endpoint] = providers[b.provider], key = process.env[`${prefix}_API_KEY`], model = process.env[`${prefix}_MODEL`];
        assert(key && model, 'Provider is not configured', 503);
        assert(Array.isArray(b.messages) && b.messages.length > 0 && b.messages.length <= 20, '1–20 messages required');
        const mode=b.mode??'General';assert(typeof mode==='string'&&Object.hasOwn(aiModes,mode),'Invalid AI mode');
        let messages;try{messages=conversationMessages(b.messages,20);}catch{assert(false,'Invalid conversation messages');}
        assert(messages.at(-1)?.role==='user','Last message must be from the user');
        assert(messages.reduce((n,m)=>n+m.content.length,0)<=64000,'Conversation context exceeds 64,000 characters');
        return send(await completeChat(b.provider,messages,'You are VEYLQON AI, an external-model powered assistant. Do not claim access to private VEYLQON information, browsing or actions. '+aiModes[mode]));
    }
}
export async function completeChat(provider,messages,system){
    assert(typeof provider==='string'&&Object.hasOwn(providers,provider),'Unknown AI provider');
    const [prefix,endpoint]=providers[provider],key=process.env[prefix+'_API_KEY'],model=process.env[prefix+'_MODEL'];
    assert(key&&model,'Provider is not configured',503);
        let response;
        try {
            response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...messages], max_tokens: 1000 }), redirect:'error', signal: AbortSignal.timeout(35000) });
        }
        catch {
            assert(false, 'AI provider connection failed', 502);
        }
        assert(response.ok, `Provider returned HTTP ${response.status}`, 502);
        let result;try{result=await response.json();}catch{assert(false,'Invalid provider response',502);}
        const reply = result.choices?.[0]?.message?.content;
        assert(typeof reply === 'string' && reply.trim() && reply.length<=8000, 'Provider returned no text', 502);
    return {reply:reply.trim(),provider,model};
}
