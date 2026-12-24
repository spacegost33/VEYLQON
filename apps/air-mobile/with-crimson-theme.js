// Standalone AIR's original Crimson HALO palette, including native dialogs
// and splash. Keep the existing layout and no changes to other products.
const {withAndroidColors,withAndroidColorsNight,withAndroidStyles}=require('expo/config-plugins');
const colors={colorPrimary:'#F06B80',colorAccent:'#FFA4B1',splashscreen_background:'#130C12',iconBackground:'#110C11'};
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
