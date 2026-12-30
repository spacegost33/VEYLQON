export const celebrationQuotes=Object.freeze([
 'Keep moving. Every step matters.',
 'You showed up. That is where progress begins.',
 'One more step. One stronger you.',
 'Small steps build extraordinary journeys.',
 'Your effort today is tomorrow’s strength.',
 'The rhythm is yours. Keep it going.',
 'Consistency beats perfection.',
 'A little farther, a little stronger.',
 'Progress is built one day at a time.',
 'Make today count, then do it again.',
 'Your journey is moving forward.',
 'You earned this moment. Keep going.',
 'Every finish is another beginning.',
 'Trust the effort, not the clock.',
 'Move at your pace. Make it yours.',
 'Rest, recover, return stronger.'
]);
// Randomize among all other quotes. A constant/mock random source still cannot immediately repeat.
export function chooseCelebrationQuote(lastIndex=-1,random=Math.random){const eligible=celebrationQuotes.map((_,i)=>i).filter(i=>i!==lastIndex);const raw=Number(random());const n=Math.max(0,Math.min(eligible.length-1,Math.floor((Number.isFinite(raw)?raw:0)*eligible.length)));const index=eligible[n];return {index,quote:celebrationQuotes[index]}}
export function completionReceipt(data,{owner,sessionId=null,synced=false,lastQuote=-1,random}={}){
 if(!owner||!data)throw Error('Saved activity receipt requires an account and activity.');const q=chooseCelebrationQuote(lastQuote,random);const num=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
 return {owner,sessionId,synced:Boolean(synced),sport:String(data.type||'Workout'),title:String(data.title||'Activity'),distanceKm:num(data.distance),minutes:num(data.minutes),quote:q.quote,quoteIndex:q.index};
}
export function syncConfirmed(receipt,pending,owner){if(!receipt||receipt.owner!==owner||!receipt.sessionId||!Array.isArray(pending))return receipt;if(pending.some(row=>row.id===receipt.sessionId))return receipt;return {...receipt,synced:true}}

// Format the server's deterministic record ID from the session hash (first 32 hex digits).
export function activityIdFromDigest(digest){
 if(typeof digest!=='string'||!/^[a-f0-9]{64}$/i.test(digest))throw Error('Invalid activity digest');
 const h=digest.slice(0,32).toLowerCase();
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
