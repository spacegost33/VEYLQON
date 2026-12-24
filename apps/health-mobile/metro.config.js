const {getDefaultConfig}=require('expo/metro-config');
const path=require('node:path');
const config=getDefaultConfig(__dirname);
// The shared central AIR client is outside this standalone Expo project.
// Resolve its React Native dependency from this app's own installed modules.
config.watchFolders=[...new Set([...(config.watchFolders||[]),path.resolve(__dirname,'../shared'),path.resolve(__dirname,'../air-mobile/assets')])];
config.resolver.nodeModulesPaths=[path.join(__dirname,'node_modules')];
module.exports=config;
