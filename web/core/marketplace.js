// Listing policy shared by the public landing page and signed-in Services hub.
// A public Android release enters automatically through the trusted registry.
// Add a product ID here only when its development officially begins. A product
// with a release always wins over Coming soon. Removing a listing never removes
// account data, routes, records or mobile services.
import {appServices} from './ecosystem-model.js';
export const activeMarketplaceDevelopment=Object.freeze(['learn','store']);
// Deferred by product decision. Remove an ID from this list only when it is
// explicitly reintroduced into the roadmap, even if old APK tags still exist.
export const deferredMarketplaceProducts=Object.freeze(['finance','pay','cloud','developer']);
export const marketplaceProducts=Object.freeze([['life','Life OS','Your day, in sync'],...appServices]);
export function marketplaceListings(state,active=activeMarketplaceDevelopment){
 const development=new Set(active);
 return marketplaceProducts.flatMap(([id,label,description])=>{
  if(deferredMarketplaceProducts.includes(id))return [];
  const name=id==='store'?'VEYLQON Shop':label;
  if(Object.hasOwn(state?.releases||{},id))return [{id,name,description,availability:'released'}];
  if(development.has(id))return [{id,name,description,availability:'development'}];
  return [];
 });
}
