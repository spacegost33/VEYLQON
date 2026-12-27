import {registerRootComponent} from 'expo';
import React from 'react';
import StartupGuard from './src/startup-guard';
const loadFitvyn=()=>require('./App');
function Root(){return React.createElement(StartupGuard,{load:loadFitvyn});}
registerRootComponent(Root);
