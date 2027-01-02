const {getDefaultConfig}=require('expo/metro-config');
const path=require('node:path');
const config=getDefaultConfig(__dirname);
config.watchFolders=[...new Set([...(config.watchFolders||[]),path.resolve(__dirname,'../../web/core'),path.resolve(__dirname,'../../web/mentorslate'),path.resolve(__dirname,'../shared'),path.resolve(__dirname,'../air-mobile/assets')])];
config.resolver.nodeModulesPaths=[path.join(__dirname,'node_modules')];
module.exports=config;
