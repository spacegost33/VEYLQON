import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState,NativeModules,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {documentBytes,DOCUMENT_MAX_BYTES,reviewedDocument,validExportFilename} from './air-document-policy.mjs';
const native=NativeModules.AirDocumentWorkspace;
const styles=StyleSheet.create({
 panel:{backgroundColor:'#1C2925',padding:15,borderRadius:22,gap:12,borderColor:'#34463D',borderWidth:1},
 title:{color:'#eef1e8',fontSize:17,fontWeight:'700'},hint:{color:'#c2cfc0',fontSize:13,lineHeight:19},
 input:{backgroundColor:'#101916',color:'#eef1e8',borderWidth:1,borderColor:'#718477',borderRadius:12,padding:12,minHeight:44,fontSize:15},
 button:{backgroundColor:'#D0E7C7',borderRadius:12,minHeight:44,justifyContent:'center',padding:10},label:{color:'#17241B',fontWeight:'700',textAlign:'center'},
 error:{color:'#f5d9b5',fontSize:14,lineHeight:20}
});
const Button=({label,onPress,disabled=false})=><Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button,disabled&&{opacity:.55}]}><Text style={styles.label}>{label}</Text></Pressable>;
const replaceDraft=()=>new Promise(resolve=>Alert.alert('Replace current draft?','The current editor contents will be replaced only after a new document is chosen or a code draft is copied.',[{text:'Keep current',style:'cancel',onPress:()=>resolve(false)},{text:'Replace draft',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
const ask=({filename,bytes})=>new Promise(resolve=>Alert.alert('Save exact document draft?',filename+' · '+bytes+' UTF-8 bytes\n\nAIR will open the Android save picker. Review the editor first; you choose the final location. AIR does not execute or upload these contents.',[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Choose location',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));

/** Local workspace only. No automatic import/export or model request. */
export default function AirDocumentWorkspace({account,disabled=false,suggestedDraft=null}){
 const [name,setName]=useState('air-note.txt'),[content,setContent]=useState(''),[source,setSource]=useState(''),[status,setStatus]=useState(''),[working,setWorking]=useState(false);
 const live=useRef(true),operation=useRef(null),current=useRef({account,disabled});
 current.current={account,disabled};
 const eligible=()=>live.current&&current.current.account===account&&!!account&&!current.current.disabled;
 function clear(){setName('air-note.txt');setContent('');setSource('');setStatus('')}
 useEffect(()=>{
  live.current=true;clear();setWorking(false);
  const sub=AppState.addEventListener('change',s=>{
   const op=operation.current;
   if(s==='active'){if(op?.away)op.returned=true;return}
   // Exactly one background excursion is expected for a system picker.
   // Leaving again, or leaving the draft review, invalidates that operation.
   if(op?.phase==='picker'&&!op.returned){op.away=true;return}
   operation.current=null;if(op&&account)native?.cancel(account);setWorking(false);clear();
  });
  return()=>{live.current=false;operation.current=null;if(account)native?.cancel(account);sub.remove()};
 },[account]);
 const cancel=()=>{
  operation.current=null;if(native&&account)native.cancel(account);setWorking(false);clear();
  setStatus('Cancelled. If Android had already started a save, check the chosen location.');
 };
 const run=async fn=>{
  if(!eligible()||operation.current||AppState.currentState!=='active'||!native)return;
  const id={phase:'review',away:false,returned:false};operation.current=id;setWorking(true);setStatus('');
  const active=()=>eligible()&&operation.current===id;
  try{await fn(active,async promiseFactory=>{
    if(!active()||AppState.currentState!=='active')return null;
    id.phase='picker';
    const value=await promiseFactory();
    if(!active())return null;
    // Some Android versions deliver the activity result just before RN
    // publishes AppState active. Give the real return a brief opportunity.
    for(let i=0;i<20&&AppState.currentState!=='active'&&active();i++)await new Promise(resolve=>setTimeout(resolve,50));
    return active()&&AppState.currentState==='active'?value:null;
  })}
  catch(e){if(eligible()&&operation.current===id)setStatus(e?.message||'Document operation failed.')}
  finally{if(operation.current===id){operation.current=null;if(live.current){setWorking(false);if(AppState.currentState!=='active')clear()}}}
 };
 const open=()=>run(async (active,pick)=>{
  if(content&&(!await replaceDraft()||!active()))return;
  const value=await pick(()=>native.openText(account));
  if(!active()||!value)return;
  if(documentBytes(value.content)!==value.bytes)throw Error('Document result could not be verified.');
  setSource(value.name);setName(validExportFilename(value.name)?value.name:'air-note.txt');setContent(value.content);setStatus('Selected file loaded into AIR memory. Edits never change the original.');
 });
 const save=()=>run(async (active,pick)=>{
  const value=reviewedDocument(name,content);
  if(!value)throw Error('Choose a supported filename and UTF-8 content of at most 32 KiB.');
  if(!await ask(value)||!active()||AppState.currentState!=='active')return;
  const result=await pick(()=>native.exportText(account,value.filename,value.content));
  if(!active()||!result)return;
  if(result.bytes!==value.bytes)throw Error('Could not verify saved byte count.');
  setStatus('Saved '+result.bytes+' UTF-8 bytes through the selected Android provider.');
 });
 const useDraft=()=>run(async active=>{
  const value=reviewedDocument(suggestedDraft?.filename,suggestedDraft?.content);
  if(!value)throw Error('No supported code draft is available.');
  if(content&&(!await replaceDraft()||!active()||AppState.currentState!=='active'))return;
  if(active()){setName(value.filename);setContent(value.content);setSource('AIR code draft · review before use');setStatus('Draft copied into local workspace. Not executed.')}
 });
 const bytes=documentBytes(content),locked=!native||!account||disabled||working;
 const draft=reviewedDocument(suggestedDraft?.filename,suggestedDraft?.content);
 return <View style={styles.panel}>
  <Text style={styles.title}>Documents · Local workspace</Text>
  <Text style={styles.hint}>Open one UTF-8 text, Markdown, CSV or code file using Android's picker. Edit in memory and save a new document only after review. No directory scanning, automatic writes to the imported file, execution, model upload or AIR network calls.</Text>
  {!native&&<Text style={styles.error}>Document picker not available in this build.</Text>}
  <Button label="Choose document to read" disabled={locked} onPress={open}/>
  {!!draft&&<Button label="Use latest AIR code draft" disabled={locked} onPress={useDraft}/>}
  {!!source&&<Text style={styles.hint}>Source: {source}</Text>}
  <Text style={styles.hint}>New document filename (extension required)</Text>
  <TextInput accessibilityLabel="Output filename" autoCapitalize="none" autoCorrect={false} editable={!locked} value={name} onChangeText={setName} maxLength={75} style={styles.input}/>
  <Text style={styles.hint}>{bytes===null?'Content contains unsupported characters or exceeds 32 KiB.':bytes+' / '+DOCUMENT_MAX_BYTES+' UTF-8 bytes'}</Text>
  <TextInput accessibilityLabel="Review and edit exact document draft" autoCorrect={false} editable={!locked} value={content} multiline maxLength={DOCUMENT_MAX_BYTES} onChangeText={setContent} style={[styles.input,{minHeight:160,textAlignVertical:'top'}]}/>
  <Button label="Review and save as new document" disabled={locked||bytes===null||!validExportFilename(name)} onPress={save}/>
  {working?<Button label="Cancel document operation" onPress={cancel}/>:<Button label="Discard local workspace" disabled={disabled} onPress={clear}/>}
  {!!status&&<Text accessibilityLiveRegion="polite" style={styles.hint}>{status}</Text>}
  <Text style={styles.hint}>The workspace is not stored in AIR. Android providers may sync files you explicitly save to them.</Text>
 </View>;
}
