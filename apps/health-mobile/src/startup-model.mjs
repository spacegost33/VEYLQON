// Settings stores must never open during application module evaluation.
// Cache only a successfully initialized DB; a transient error can be retried later.
export function lazySettingsDatabase(SQLite,name,schema){
 let db;
 return ()=>{
  if(db)return db;
  const next=SQLite.openDatabaseSync(name);
  try{next.execSync(schema);}catch(error){try{next.closeSync?.()}catch{}throw error}
  db=next;return db;
 };
}
export function loadStartupApp(loader){
 try{
  const component=loader()?.default;
  if(!component||(typeof component!=='function'&&typeof component!=='object'))throw new Error('Application entry unavailable');
  return {component,error:null};
 }catch(error){return {component:null,error}}
}
