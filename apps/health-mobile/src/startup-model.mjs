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

// Never display or transmit arbitrary exception text: it may contain account data.
// Stable, actionable codes tell support which failure family occurred.
export function startupDiagnostic(phase,error){
 const prefix=phase==='MODULE'?'MODULE':phase==='SCREEN'?'SCREEN':'RENDER';
 const message=typeof error?.message==='string'?error.message:'';
 if(/text strings must be rendered|raw.?text/i.test(message))return prefix+'-TEXT';
 if(/invalid (?:calendar|weekly|month|date|time)|invalid time value/i.test(message))return prefix+'-DATE';
 if(/rendered (?:more|fewer) hooks|invalid hook call/i.test(message))return prefix+'-HOOK';
 if(/sqlite|database|storage/i.test(message))return prefix+'-STORAGE';
 if(/native module|turbomodule|view manager/i.test(message))return prefix+'-NATIVE';
 if(error?.name==='TypeError')return prefix+'-TYPE';
 if(error?.name==='ReferenceError')return prefix+'-REFERENCE';
 if(error?.name==='RangeError')return prefix+'-RANGE';
 return prefix+'-OTHER';
}
