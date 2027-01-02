const order=['health','ai','learn','connect','meet','store'];
const active=new Set(['learn','store']);
const knownReleased=new Set(['health','ai']);
export function visibleServices(releases,status){
 return order.filter(id=>Object.hasOwn(releases||{},id)||active.has(id)||(status!=='ready'&&knownReleased.has(id)));
}
export function serviceLabel(id){return ({life:'Livtide',health:'Fitvyn',ai:'AIR',learn:'MentorSlate',store:'Bookvyn'})[id]||'VEYLQON '+id[0].toUpperCase()+id.slice(1);}
