// External apps may only open a review. Every fixed transcript goes through
// the foreground Health account's explicit on-screen confirmation.
// Never accept a free-form URL command, an extra parameter, or forced execution.
const sports=Object.freeze({run:'run',walk:'walk',cycle:'cycle',hike:'hike'});
const verbs=Object.freeze({start:'record',pause:'pause',resume:'resume',finish:'finish'});
export function healthAirReviewSpec(url){
 if(typeof url!=='string')return null;
 const match=/^novahealth:\/\/air\?review=(run|walk|cycle|hike)\.(start|pause|resume|finish)$/.exec(url);
 return match?Object.freeze({sport:sports[match[1]][0].toUpperCase()+sports[match[1]].slice(1),phase:match[2],transcript:verbs[match[2]]+' my '+sports[match[1]]}):null;
}

export function healthAirReview(url){return healthAirReviewSpec(url)?.transcript||''}
