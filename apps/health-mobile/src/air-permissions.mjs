// These are local, purpose-specific permissions, not Android system permissions.
// The caller still checks Android permissions and executes only registered actions.
export const airPermissionKeys=Object.freeze(['microphone','networkSpeech','workout','otherActivity','cloud','modelCloud']);
export function airPermissionRecord(input){
  return Object.fromEntries(airPermissionKeys.map(key=>[key,input?.[key]===true]));
}
export function airPermissionKey(origin,account){
  if(typeof origin!=='string'||!origin||!account)return null;
  return JSON.stringify([origin,String(account)]);
}
export function updateAirPermission(record,key,granted){
  if(!airPermissionKeys.includes(key))throw Error('Unknown AIR permission');
  return {...airPermissionRecord(record),[key]:granted===true};
}
