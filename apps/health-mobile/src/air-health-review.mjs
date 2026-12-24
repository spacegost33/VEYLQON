// External apps may only open a review. Every fixed transcript goes through
// AirPanel's explicit-action confirmation and the account's workout grant.
// Never accept a free-form URL command, an extra parameter, or forced execution.
const sports=Object.freeze({run:'run',walk:'walk',cycle:'cycle',hike:'hike'});
const verbs=Object.freeze({start:'record',pause:'pause',resume:'resume',finish:'finish'});
export function healthAirReview(url){
 if(typeof url!=='string')return '';
 const match=/^novahealth:\/\/air\?review=(run|walk|cycle|hike)\.(start|pause|resume|finish)$/.exec(url);
 return match?verbs[match[2]]+' my '+sports[match[1]]:'';
}
