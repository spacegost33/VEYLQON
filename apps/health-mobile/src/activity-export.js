// Explicit user-triggered exports. No coordinates, email or access token in CSV.
const csvCell = value => { const clean=String(value ?? '').replace(/[\r\n]+/g, ' '); const safe=/^[\s]*[=+@-]/.test(clean) ? '\''+clean : clean; return '"'+safe.replace(/"/g,'""')+'"'; };
export function activityCsv(rows) {
  const header = ['Date','Activity','Sport','Distance (km)','Duration (min)','Source'];
  const entries = Array.isArray(rows) ? rows : [];
  return [header,...entries.map(a=>[a.date,a.title,a.type,Number(a.distance||0).toFixed(3),Number(a.minutes||0).toFixed(1),a.source||'unknown'])].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
export function activitySummary(a) {
  return `${a.title||'Workout'}\n${a.date||''} · ${Number(a.distance||0).toFixed(2)} km · ${Math.round(Number(a.minutes||0))} min\nShared from VEYLQON Health. Route coordinates are not included.`;
}
export function activityMetrics(rows) {
  const items=(Array.isArray(rows)?rows:[]).filter(a=>!a.deleted&&Number.isFinite(Number(a.distance))&&Number(a.distance)>=0);
  const bySport={};
  for(const a of items){const k=a.type||'Other';const d=Number(a.distance||0);if(!bySport[k])bySport[k]={distance:0,sessions:0,minutes:0};bySport[k].distance+=d;bySport[k].sessions++;bySport[k].minutes+=Math.max(0,Number(a.minutes)||0)}
  return bySport;
}
