import React from 'react';
import Portal from '../shared/skilqon/Portal';
import OfflineReader,{offlineStore} from '../shared/skilqon/OfflineReader';
import {saveUserSelectedFile} from '../shared/skilqon/native-export';
export default function App(){return <Portal role="T" offlineStore={offlineStore} OfflineReader={OfflineReader} saveFile={saveUserSelectedFile}/>}
