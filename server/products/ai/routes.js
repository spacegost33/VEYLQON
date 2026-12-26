import { aiModes, conversationMessages } from '../../../web/core/ai-workspace.js';
import { assert } from '../../core/util.js';
import { interpretAir } from './air-intent.js';
import { draftLifeAction } from './life-agent.js';
import {veylqonModelConfig,veylqonAgentModelConfig,cloudRequestOptions} from './veylqon-provider.js';
import {pythonAirSelected,pythonAirAvailable,pythonAirHealthy} from './air-python-binding.js';
import {builtInAirComplete} from './air-built-in.js';
import {airAnswerStream} from './air-answer-stream.js';
import {airAgent,airAgentTasks,airAgentExecute} from './air-agent.js';
import {airPlanDraft} from './air-plan-draft.js';
import {airResearch} from './air-research.js';
import {airMemory} from './air-memory.js';
import {airAdmin} from './air-admin.js';
import {airWorkflows,draftWorkflow} from './air-workflows.js';
import {AIR_MODEL_VERSION} from '../../../apps/health-mobile/src/air-model.mjs';
// OpenAI-compatible chat adapters. Models must be set explicitly by the operator.
const providers = { gemini: ['GEMINI', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'], grok: ['GROK', 'https://api.x.ai/v1/chat/completions'], deepseek: ['DEEPSEEK', 'https://api.deepseek.com/chat/completions'], groq: ['GROQ', 'https://api.groq.com/openai/v1/chat/completions'], openrouter: ['OPENROUTER', 'https://openrouter.ai/api/v1/chat/completions'], openai: ['OPENAI', 'https://api.openai.com/v1/chat/completions'] };
function configFor(provider) {
    if(provider==='veylqon')return veylqonModelConfig();
    if(typeof provider!=='string'||!Object.hasOwn(providers,provider))return null;
    const [prefix,endpoint]=providers[provider],key=process.env[prefix+'_API_KEY'],model=process.env[prefix+'_MODEL'];
    return key&&model?{endpoint,key,model}:null;
}
const knownProvider=id=>typeof id==='string'&&(id==='veylqon'||Object.hasOwn(providers,id));
export function configuration(ctx) { const first=veylqonModelConfig();return [{id:'veylqon',available:true,chatAvailable:!!first,streamAvailable:pythonAirSelected()?pythonAirAvailable(ctx):!!first,model:first?.model||AIR_MODEL_VERSION}, ...Object.entries(providers).map(([id, [prefix]]) => ({ id, available: !!process.env[`${prefix}_API_KEY`] && !!process.env[`${prefix}_MODEL`], model: process.env[`${prefix}_MODEL`] || '' }))]; }
export default async function ai(ctx) {
    const { path, method, body, send } = ctx;
    if (path === '/api/ai/providers' && method === 'GET')
        return send(configuration(ctx));
    if (path === '/api/ai/life-draft' && method === 'POST')
        return send(await draftLifeAction(ctx, completeChat));
    if(path==='/api/ai/air-workflows/plan'&&method==='POST')return send(await draftWorkflow(ctx));
    if(path==='/api/ai/air-workflows')return send(await airWorkflows(ctx));
    if (path === '/api/ai/air-admin')return send(await airAdmin(ctx));
    if (path === '/api/ai/air-memory')return send(await airMemory(ctx));
    if (path === '/api/ai/air-research' && method === 'POST')return send(await airResearch(ctx));
    if (path === '/api/ai/air-agent/tasks' && method === 'GET')return airAgentTasks(ctx);
    if (path === '/api/ai/air-agent/status' && method === 'GET')return send({configured:pythonAirSelected()?await pythonAirHealthy(ctx):!!veylqonAgentModelConfig()});
    if (path === '/api/ai/air-agent/plan' && method === 'POST')return send(await airPlanDraft(ctx));
    if (path === '/api/ai/air-agent/execute' && method === 'POST')return send(await airAgentExecute(ctx));
    if (path === '/api/ai/air-agent' && method === 'POST')return airAgent(ctx);
    if (path === '/api/ai/air-answer-stream' && method === 'POST')
        return airAnswerStream(ctx);
    if (path === '/api/ai/air-intent' && method === 'POST')
        return send(await interpretAir(ctx, async (...args)=>{
            const local=await builtInAirComplete(...args);
            // Cheap supported commands and greetings must never wait for a model.
            return veylqonModelConfig()&&JSON.parse(local.reply).action==='clarify'?completeChat(...args):local;
        }));
    if (path === '/api/ai/chat' && method === 'POST') {
        const b = await body();
        assert(b.consent === true, 'Confirm that messages will be sent to the selected external provider');
        assert(knownProvider(b.provider), 'Unknown AI provider');
        assert(configFor(b.provider), 'Provider is not configured', 503);
        assert(Array.isArray(b.messages) && b.messages.length > 0 && b.messages.length <= 20, '1–20 messages required');
        const mode=b.mode??'General';assert(typeof mode==='string'&&Object.hasOwn(aiModes,mode),'Invalid AI mode');
        let messages;try{messages=conversationMessages(b.messages,20);}catch{assert(false,'Invalid conversation messages');}
        assert(messages.at(-1)?.role==='user','Last message must be from the user');
        assert(messages.reduce((n,m)=>n+m.content.length,0)<=64000,'Conversation context exceeds 64,000 characters');
        return send(await completeChat(b.provider,messages,'You are VEYLQON AI, an external-model powered assistant. Do not claim access to private VEYLQON information, browsing or actions. '+aiModes[mode]));
    }
}
export async function completeChat(provider,messages,system){
    assert(knownProvider(provider),'Unknown AI provider');
    const config=configFor(provider);assert(config,'Provider is not configured',503);
    const {endpoint,key,model}=config;
    if(config.backend==='cloudflare')assert(messages.reduce((n,m)=>n+m.content.length,0)<=12000,'Managed AIR conversation exceeds 12,000 characters');
        let response;
        try {
            response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...messages], max_tokens: 1000, ...(provider==='veylqon'?{temperature:0.2}:{}) ,...cloudRequestOptions(config) }), redirect:'error', signal: AbortSignal.timeout(35000) });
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
