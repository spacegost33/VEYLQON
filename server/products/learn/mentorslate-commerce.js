/* Persistent, owner-only release policy. Provider availability is determined by
 * trusted server-side adapters, never by a dashboard checkbox, client, or env
 * flag on its own. The free-first default grants no paid entitlement. */
import {assert,now} from '../../core/util.js';
const keys=Object.freeze(['paidCourses','paidCoaching','subscriptions','trainerPayouts']);
const off=()=>Object.fromEntries(keys.map(k=>[k,false]));
const allFalse=o=>keys.every(k=>!o[k]);
const defaultRefund=()=>({windowDays:0,allowUnstartedCourse:false,allowCoachingCancellation:false,allowSubscriptionCancellation:false});
const safeObject=v=>v&&typeof v==='object'&&!Array.isArray(v);
export const defaultCommerce=()=>({planned:off(),active:off(),refund:defaultRefund(),revision:null,updated:null});
function flags(v){assert(safeObject(v)&&Object.keys(v).length===keys.length&&keys.every(k=>typeof v[k]==='boolean'),'Invalid commerce switches');return Object.fromEntries(keys.map(k=>[k,v[k]]))}
function refundPolicy(v){assert(safeObject(v)&&Object.keys(v).length===4&&Number.isSafeInteger(v.windowDays)&&v.windowDays>=0&&v.windowDays<=90&&['allowUnstartedCourse','allowCoachingCancellation','allowSubscriptionCancellation'].every(k=>typeof v[k]==='boolean'),'Invalid refund policy');return {windowDays:v.windowDays,allowUnstartedCourse:v.allowUnstartedCourse,allowCoachingCancellation:v.allowCoachingCancellation,allowSubscriptionCancellation:v.allowSubscriptionCancellation}}
export function validateCommerceSettings(v){assert(safeObject(v)&&Object.keys(v).length===3,'Invalid commerce settings');const planned=flags(v.planned),active=flags(v.active),refund=refundPolicy(v.refund);assert(keys.every(k=>!active[k]||planned[k]),'An enabled feature must be part of the launch plan');assert(!active.trainerPayouts||active.paidCourses||active.paidCoaching,'Trainer payouts require a paid trainer service');return {planned,active,refund}}
const row=async(db,sql,args=[]) => (await db.query(sql,args)).rows[0];
const lock=db=>db.dialect==='postgres'?' FOR UPDATE':'';
export async function getCommerceSettings(db,forUpdate=false){const r=await row(db,'SELECT data,revision,updated FROM sq_commerce_settings WHERE key=?'+(forUpdate?lock(db):''),['launch']);if(!r)return defaultCommerce();const data=validateCommerceSettings(JSON.parse(r.data));return {...data,revision:Number(r.revision),updated:r.updated}}
/* No production adapter is installed in RC09. This hard fail-closed contract is
 * deliberately not inferred from saved plans/merchant identifiers. A later
 * verified provider implementation supplies this capability from server code. */
export const commerceProviderReadiness=()=>Object.freeze({provider:null,checkout:false,refunds:false,payouts:false,subscriptions:false,reason:'No verified payment or settlement provider configured.'});
export function effectiveCommerce(settings,readiness=commerceProviderReadiness()){
 const active=settings.active;
 const payments=readiness.checkout===true&&!!readiness.provider;
 const paidCourses=payments&&active.paidCourses===true,paidCoaching=payments&&active.paidCoaching===true,subscriptions=payments&&readiness.subscriptions===true&&active.subscriptions===true,trainerPayouts=payments&&readiness.payouts===true&&active.trainerPayouts===true&&(paidCourses||paidCoaching);
 return {paidCourses,paidCoaching,subscriptions,trainerPayouts,payments:paidCourses||paidCoaching||subscriptions,refunds:readiness.refunds===true&&(paidCourses||paidCoaching||subscriptions),payouts:trainerPayouts,reason:payments?'Runtime paid features follow the administrator launch switches.':'MentorSlate launches free. '+readiness.reason};
}
export function validateActivation(data,readiness=commerceProviderReadiness()){
 const active=data.active;if(allFalse(active))return;
 assert(readiness.checkout===true&&!!readiness.provider,'Activation requires a verified merchant checkout adapter',409);
 assert(!active.subscriptions||readiness.subscriptions===true,'Subscription payment integration is not ready',409);
 assert(!active.trainerPayouts||readiness.payouts===true,'Trainer settlement integration is not ready',409);
 assert(readiness.refunds===true,'Refund reconciliation is not ready',409);
 // Trainer sales must not accumulate balances without safe settlement.
 assert(!(active.paidCourses||active.paidCoaching)||readiness.payouts===true,'Trainer sales require verified settlement configuration',409);
}
export async function updateCommerceSettings(db,b,actor,audit,readiness=commerceProviderReadiness()){
 assert(safeObject(b)&&b.confirmed===true,'Confirm release policy changes');
 const data=validateCommerceSettings(b.data);validateActivation(data,readiness);
 return db.transaction(async tx=>{
  const previous=await getCommerceSettings(tx,true);
  assert(previous.revision===(b.revision??null),'Release settings changed; refresh',409);
  const at=now();
  if(previous.revision===null){
   const inserted=await tx.query('INSERT INTO sq_commerce_settings(key,data,revision,updated) VALUES(?,?,0,?) ON CONFLICT(key) DO NOTHING',['launch',JSON.stringify(data),at]);
   assert(inserted.count===1,'Release settings changed; refresh',409);
  } else {
   const written=await tx.query('UPDATE sq_commerce_settings SET data=?,revision=revision+1,updated=? WHERE key=? AND revision=?',[JSON.stringify(data),at,'launch',previous.revision]);
   assert(written.count===1,'Release settings changed; refresh',409);
  }
  const next=await getCommerceSettings(tx);
  await audit(tx,actor,'commerce_launch_policy',{revision:next.revision,planned:next.planned,active:next.active,refund:next.refund});
  return next;
 });
}
