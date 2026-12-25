// Standalone AIR's original Crimson HALO palette, including native dialogs
// and splash. Match parent graphite surfaces and AIR crimson; no changes to other products.
const {withAndroidColors,withAndroidColorsNight,withAndroidStyles}=require('expo/config-plugins');
const colors={colorPrimary:'#BA2C3D',colorAccent:'#FF8992',splashscreen_background:'#151B20',iconBackground:'#151B20'};
function applyColors(c){
 const r=c.modResults.resources;
 r.color??=[];
 for(const [name,hex] of Object.entries(colors)){
  r.color=r.color.filter(row=>row.$?.name!==name);
  r.color.push({$:{name},_:hex});
 }
 return c;
}
module.exports=config=>{
 if(config.android?.package!=='com.veylqon.air')throw Error('Crimson theme applies only to standalone AIR.');
 config=withAndroidColors(config,applyColors);
 config=withAndroidColorsNight(config,applyColors);
 return withAndroidStyles(config,c=>{
  const style=c.modResults.resources.style?.find(s=>s.$?.name==='AppTheme');
  if(!style)throw Error('AIR native theme missing');
  style.$.parent='Theme.AppCompat.NoActionBar';
  const entries={'colorPrimary':'@color/colorPrimary','colorAccent':'@color/colorAccent','android:windowLightStatusBar':'false','android:windowLightNavigationBar':'false','android:windowBackground':'@color/splashscreen_background'};
  style.item??=[];
  for(const [name,value] of Object.entries(entries)){
   style.item=style.item.filter(row=>row.$?.name!==name);
   style.item.push({$:{name},_:value});
  }
  return c;
 });
};
