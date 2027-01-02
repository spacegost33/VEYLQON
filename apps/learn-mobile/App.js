import React,{useState} from 'react';
import {View,Text,Pressable,StyleSheet} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {openAIR} from '../shared/air-client';
import Portal from '../shared/skilqon/Portal';
import OfflineReader,{offlineStore} from '../shared/skilqon/OfflineReader';
import {saveUserSelectedFile} from '../shared/skilqon/native-export';
import LegacyLearnApp from './LegacyLearnApp';
export default function App(){
 const [classic,setClassic]=useState(false);
 return <SafeAreaProvider><SafeAreaView style={styles.root}><View style={styles.rail}>
 <Text style={styles.label}>MentorSlate by VEYLQON</Text>
 <Pressable accessibilityRole="button" onPress={()=>setClassic(x=>!x)} style={styles.action}><Text style={styles.label}>{classic?'New workspace':'Classic tools'}</Text></Pressable>
 <Pressable accessibilityRole="button" onPress={()=>openAIR('learn')} style={styles.action}><Text style={styles.label}>AIR</Text></Pressable>
 </View><View style={{flex:1}}>{classic?<LegacyLearnApp/>:<Portal role="L" offlineStore={offlineStore} OfflineReader={OfflineReader} saveFile={saveUserSelectedFile}/>}</View></SafeAreaView></SafeAreaProvider>
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:'#08090B'},rail:{backgroundColor:'#08090B',paddingHorizontal:12,paddingVertical:4,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},label:{fontSize:12,color:'#E9EDF0'},action:{padding:8}})
