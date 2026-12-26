// Separate AIR operator scope. Global administrators do not automatically gain
// AIR access. No credentials, per-user facts, raw logs or prompts are returned.
import {assert} from '../../core/util.js';
import {isAdmin} from '../../core/auth.js';
import {managedAirQuota,veylqonModelConfig,veylqonAgentModelConfig} from './veylqon-provider.js';
export async function airAdmin({db,user,method},env=process.env){
 assert(user?.id,'Sign in required',401);
 assert(method==='GET','AIR settings are managed by the deployment operator',405);
 const allowed=new Set(String(env.VEYLQON_AIR_ADMIN_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean));
 assert(allowed.has(String(user.email||'').toLowerCase())&&(!user.emailRequired||user.emailVerified)&&await isAdmin(db,user),'AIR administrator only',403);
 const quota=managedAirQuota(env);
 const basic=veylqonModelConfig(env),advanced=veylqonAgentModelConfig(env);
 const mem=(await db.query('SELECT COUNT(*) AS n FROM nx2_records WHERE kind=? AND deleted=0',['ai.memories'])).rows[0];
 return {admin:true,cloudConfigured:!!basic,conversationModel:basic?.model||null,advancedModel:advanced?.model||null,quota,referenceLookup:env.VEYLQON_AIR_RESEARCH_ENABLED==='true',savedFacts:Number(mem?.n??0)};
}
