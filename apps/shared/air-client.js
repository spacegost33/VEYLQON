import {Alert,Linking,NativeModules,Platform} from 'react-native';
const STORE='https://veylqon.pages.dev/';
// Do not use an unrestricted implicit URI fallback; another installed app may
// register that scheme. Only the package-targeted native bridge can open AIR.
export async function openAIR(){
 if(Platform.OS==='android'){
  try{
   if(await NativeModules.VeylqonAirClient?.open()===true)return true;
  }catch{}
 }
 Alert.alert('Open central AIR','Install or update VEYLQON AIR from the official marketplace. Sign in to the same VEYLQON account there; this product does not transfer your credentials or private data.',[
  {text:'Cancel',style:'cancel'},
  {text:'Open marketplace',onPress:()=>Linking.openURL(STORE).catch(()=>Alert.alert('Marketplace unavailable','Visit veylqon.pages.dev in your browser.'))}
 ]);
 return false;
}
