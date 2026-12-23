const {getDefaultConfig}=require('expo/metro-config');
const path=require('node:path');
const config=getDefaultConfig(__dirname);
// Pure shared AIR language helpers, stream client and the exact approved Silk
// frames remain in one tracked source, not duplicated or installed from Health.
const health=path.resolve(__dirname,'../health-mobile');
config.watchFolders=[...new Set([...(config.watchFolders||[]),path.join(health,'src'),path.join(health,'assets','lumen')])];
config.resolver.nodeModulesPaths=[path.join(__dirname,'node_modules')];
module.exports=config;
