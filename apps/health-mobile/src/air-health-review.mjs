// External apps may only open a review. The fixed transcript goes through
// AirPanel's inferred-action confirmation and the account's workout grant.
const actions=Object.freeze({'run.start':'record my run','run.pause':'pause my run','run.resume':'resume my run','run.finish':'finish my run'});
export function healthAirReview(url){
 if(typeof url!=='string')return '';
 const match=/^novahealth:\/\/air\?review=(run\.(?:start|pause|resume|finish))$/.exec(url);
 return match?actions[match[1]]:'';
}
