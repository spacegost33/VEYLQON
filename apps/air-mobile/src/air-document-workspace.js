import React,{useEffect,useRef,useState} from 'react';
import {Alert,AppState,NativeModules,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {documentBytes,DOCUMENT_MAX_BYTES,reviewedDocument,validExportFilename} from './air-document-policy.mjs';
import {sourceForWorkspace,workspaceRequest,reviewMiddleDiff,validWorkspaceResult} from './air-code-workspace.mjs';
import {streamAirAgent,executeReviewedPythonDraft} from './agent-client.mjs';
const native=NativeModules.AirDocumentWorkspace;
const styles=StyleSheet.create({
 panel:{backgroundColor:'#1E272D',padding:15,borderRadius:22,gap:12,borderColor:'#35434B',borderWidth:1},
 title:{color:'#F5F7FF',fontSize:17,fontWeight:'700'},hint:{color:'#A8B5BB',fontSize:13,lineHeight:19},
 input:{backgroundColor:'#151B20',color:'#F5F7FF',borderWidth:1,borderColor:'#52616A',borderRadius:12,padding:12,minHeight:46,fontSize:15},
 button:{backgroundColor:'#BA2C3D',borderRadius:12,minHeight:44,justifyContent:'center',padding:10},label:{color:'#FFFFFF',fontWeight:'700',textAlign:'center'},
 error:{color:'#F3C5A2',fontSize:14,lineHeight:20}
});
const Button=({label,onPress,disabled=false})=><Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[styles.button,disabled&&{opacity:.55}]}><Text style={styles.label}>{label}</Text></Pressable>;
const replaceDraft=()=>new Promise(resolve=>Alert.alert('Replace current draft?','The current editor contents will be replaced only after a new document is chosen or a code draft is copied.',[{text:'Keep current',style:'cancel',onPress:()=>resolve(false)},{text:'Replace draft',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
const confirm=(title,text,label)=>new Promise(resolve=>Alert.alert(title,text,[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:label,onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));
const ask=({filename,bytes})=>new Promise(resolve=>Alert.alert('Save exact document draft?',filename+' · '+bytes+' UTF-8 bytes\n\nAIR will open the Android save picker. Review the editor first; you choose the final location. AIR does not execute or upload these contents.',[{text:'Cancel',style:'cancel',onPress:()=>resolve(false)},{text:'Choose location',onPress:()=>resolve(true)}],{cancelable:true,onDismiss:()=>resolve(false)}));

/** Local editor and independent, opt-in code review. No automatic import, upload, execution or export. */
export default function AirDocumentWorkspace({account,disabled=false,suggestedDraft=null,modelAccess=null}){
 const [name,setName]=useState('air-note.txt'),[content,setContent]=useState(''),[source,setSource]=useState(''),[status,setStatus]=useState(''),[working,setWorking]=useState(false);
 const [request,setRequest]=useState(''),[proposal,setProposal]=useState(null),[result,setResult]=useState(null);
 const live=useRef(true),operation=useRef(null),current=useRef({account,disabled,modelAccess});
 current.current={account,disabled,modelAccess};
 const eligible=()=>live.current&&current.current.account===account&&!!account&&!current.current.disabled;
 function clearReview(){setProposal(null);setResult(null);setRequest('')}
 function clear(){setName('air-note.txt');setContent('');setSource('');setStatus('');clearReview()}
 function cancelOperation(){const op=operation.current;operation.current=null;op?.controller?.abort();if(op&&account)native?.cancel(account)}
 useEffect(()=>{
  live.current=true;clear();setWorking(false);
  const sub=AppState.addEventListener('change',s=>{
   const op=operation.current;
   if(s==='active'){if(op?.away)op.returned=true;return}
   // Exactly one background excursion is expected for a system picker.
   // Leaving again, or leaving the draft review, invalidates that operation.
   if(op?.phase==='picker'&&!op.returned){op.away=true;return}
   cancelOperation();setWorking(false);clear();
  });
  return()=>{live.current=false;cancelOperation();if(account)native?.cancel(account);sub.remove()};
 },[account]);
 useEffect(()=>{
  const op=operation.current;
  if(op?.model&&(!modelAccess?.token||disabled||modelAccess.token!==op.token||modelAccess.origin!==op.origin||(op.execution&&!modelAccess.execution))){
   cancelOperation();setWorking(false);
  }
  if(!modelAccess?.token||disabled){setProposal(null);setResult(null)}
 },[modelAccess?.origin,modelAccess?.token,modelAccess?.execution,disabled]);
 const cancel=()=>{
  cancelOperation();if(native&&account)native.cancel(account);setWorking(false);clear();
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
  setSource(value.name);setName(validExportFilename(value.name)?value.name:'air-note.txt');setContent(value.content);clearReview();setStatus('Selected file loaded into AIR memory. Edits never change the original.');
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
  if(active()){setName(value.filename);setContent(value.content);setSource('AIR code draft · review before use');clearReview();setStatus('Draft copied into local workspace. Not executed.')}
 });
 const modelRun=(execute,fn)=>run(async active=>{
  const access=current.current.modelAccess;
  if(!access?.token||!access?.origin||(execute&&!access.execution))throw Error('Enable online AIR Agent'+(execute?' and isolated Python execution':'')+' in settings first.');
  const op=operation.current;op.model=true;op.execution=execute;op.token=access.token;op.origin=access.origin;op.controller=new AbortController();
  const stillAllowed=()=>active()&&AppState.currentState==='active'&&!op.controller.signal.aborted&&current.current.modelAccess?.token===access.token&&current.current.modelAccess?.origin===access.origin&&(!execute||current.current.modelAccess.execution);
  await fn(stillAllowed,{...access,signal:op.controller.signal});
 });
 const requestReview=operationName=>modelRun(false,async (active,access)=>{
  setProposal(null);setResult(null);
  const selected=sourceForWorkspace(name,content),goal=workspaceRequest(request);
  if(!selected||!goal)throw Error('Choose supported source (up to 4,800 characters) and enter a request without credentials.');
  const selectedContext={operation:operationName,source:selected};
  if(!await confirm('Send this exact selected source?', 'Request:\n'+goal+'\n\nFile: '+selected.filename+'\n\n'+selected.content+'\n\nOnly this source and request are sent to the configured VEYLQON model. Do not send private keys, tokens or confidential source. AIR will not save or execute the reply.','Send selected source')||!active())return;
  setStatus('Reviewing the selected source with AIR Agent…');
  const response=await streamAirAgent({origin:access.origin,token:access.token,fetcher:access.fetcher,language:access.language,signal:access.signal,text:goal,workspaceContext:selectedContext,workspaceConsent:true});
  if(!active())return;
  const replacement=validWorkspaceResult(selectedContext,response.artifact);
  setProposal(Object.freeze({before:selected,after:replacement,reply:response.reply}));
  setStatus(replacement?'Replacement draft ready. Review the exact changes before accepting.':'Explanation ready. No changes were made.');
 });
 const stage=()=>run(async active=>{
  const reviewed=proposal;
  if(!reviewed?.after||name!==reviewed.before.filename||content!==reviewed.before.content||!current.current.modelAccess?.token)throw Error('This review is stale. Ask AIR to review the current source again.');
  const token=current.current.modelAccess.token;
  if(!await confirm('Accept reviewed code into editor?', 'Only the reviewed replacement for '+reviewed.before.filename+' will enter AIR memory. The original file will remain unchanged. Saving is a separate step.','Accept into editor')||!active()||current.current.modelAccess?.token!==token||AppState.currentState!=='active')return;
  setContent(reviewed.after.content);setSource('Reviewed AIR replacement · original unchanged');setProposal(null);setResult(null);setStatus('Replacement accepted into editor; not saved, executed or verified.');
 });
 const execute=()=>modelRun(true,async(active,access)=>{
  const selected=sourceForWorkspace(name,content);
  if(selected?.language!=='python')throw Error('Only supported Python source can run on the isolated host.');
  setResult(null);
  if(!await confirm('Send and run this exact Python source once?', 'File: '+selected.filename+'\n\n'+selected.content+'\n\nThe configured isolated execution host receives only this code. No phone filesystem, network, persistent files or ordinary shell. Code is not run automatically.','Run once')||!active())return;
  setStatus('Running reviewed Python source once…');
  const response=await executeReviewedPythonDraft({origin:access.origin,token:access.token,fetcher:access.fetcher,signal:access.signal,artifact:selected,confirmed:true});
  if(active()){setResult(response);setStatus('Python run: '+response.status+'. Captured output is not proof of correctness.')}
 });
 const bytes=documentBytes(content),locked=!native||!account||disabled||working;
 const draft=reviewedDocument(suggestedDraft?.filename,suggestedDraft?.content);
 const codeSource=sourceForWorkspace(name,content),canAsk=!!modelAccess?.token&&!!codeSource&&!!workspaceRequest(request);
 const diff=proposal?.after?reviewMiddleDiff(proposal.before.content,proposal.after.content):null;
 return <View style={styles.panel}>
  <Text style={styles.title}>Documents · Local workspace</Text>
  <Text style={styles.hint}>Open one UTF-8 text, Markdown, CSV or code file using Android's picker. Edit in memory and save a new document only after review. No directory scanning, automatic writes or automatic execution or upload. Optional code review sends only the selected file after your separate confirmation.</Text>
  {!native&&<Text style={styles.error}>Document picker not available in this build.</Text>}
  <Button label="Choose document to read" disabled={locked} onPress={open}/>
  {!!draft&&<Button label="Use latest AIR code draft" disabled={locked} onPress={useDraft}/>}
  {!!source&&<Text style={styles.hint}>Source: {source}</Text>}
  <Text style={styles.hint}>New document filename (extension required)</Text>
  <TextInput accessibilityLabel="Output filename" autoCapitalize="none" autoCorrect={false} editable={!locked} value={name} onChangeText={v=>{setName(v);setProposal(null);setResult(null)}} maxLength={75} style={styles.input}/>
  <Text style={styles.hint}>{bytes===null?'Content contains unsupported characters or exceeds 32 KiB.':bytes+' / '+DOCUMENT_MAX_BYTES+' UTF-8 bytes'}</Text>
  <TextInput accessibilityLabel="Review and edit exact document draft" autoCorrect={false} editable={!locked} value={content} multiline maxLength={DOCUMENT_MAX_BYTES} onChangeText={v=>{setContent(v);setProposal(null);setResult(null)}} style={[styles.input,{minHeight:160,textAlignVertical:'top'}]}/>
  <Text style={styles.title}>Coding assistant</Text>
  <Text style={styles.hint}>Use a selected small source file or draft. Ask for an explanation or complete replacement of this one file. No project scanning, company source access, hidden file writes, or automatic execution. Review source and remove sensitive data first.</Text>
  {!modelAccess?.token&&<Text style={styles.hint}>Enable online answers and AIR Agent in settings for model-assisted source review. The local editor works without them.</Text>}
  {!!modelAccess?.token&&<><Text style={styles.hint}>{codeSource?'Source ready for optional model review.':'Choose supported source (for example .py, .js, .ts, .html, .java; up to 4,800 characters). Obvious secret patterns and private filenames are rejected, but you must still review the text.'}</Text>
   <TextInput accessibilityLabel="Source review request" placeholder="Explain this function or request a change" placeholderTextColor="#9BAAB2" editable={!locked} multiline maxLength={1200} value={request} onChangeText={v=>{setRequest(v);setProposal(null)}} style={styles.input}/>
   <Button label="Review and ask for explanation" disabled={locked||!canAsk} onPress={()=>requestReview('explain')}/>
   <Button label="Review and ask for code changes" disabled={locked||!canAsk} onPress={()=>requestReview('revise')}/>
  </>}
  {!!proposal&&<View style={styles.panel}><Text style={styles.title}>{proposal.after?'Review replacement draft':'Source explanation'}</Text><Text selectable style={styles.hint}>{proposal.reply}</Text>
   {!!diff&&<><Text style={styles.hint}>Exact original source</Text><Text selectable style={[styles.hint,{fontFamily:'monospace'}]}>{proposal.before.content}</Text>
    <Text style={styles.hint}>Exact replacement source (not tested)</Text><Text selectable style={[styles.hint,{fontFamily:'monospace'}]}>{proposal.after.content}</Text>
    <Text style={styles.hint}>Changed middle of file · {diff.unchangedPrefix} unchanged leading lines · {diff.unchangedSuffix} unchanged trailing lines</Text>
    <Text selectable style={[styles.error,{fontFamily:'monospace'}]}>{diff.removed.join('\n')}</Text><Text selectable style={[styles.hint,{fontFamily:'monospace'}]}>{diff.added.join('\n')}</Text>
    <Button label="Accept reviewed replacement into editor" disabled={locked} onPress={stage}/>
   </>}
   <Button label="Discard AIR review" disabled={locked} onPress={()=>setProposal(null)}/>
  </View>}
  {!!modelAccess?.execution&&codeSource?.language==='python'&&<Button label="Review and run editor Python once" disabled={locked} onPress={execute}/>}
  {!!result&&<View style={styles.panel}><Text style={styles.title}>Captured Python output · {result.status}</Text><Text style={styles.hint}>Exit code: {result.exitCode??'—'}. A successful exit does not prove correctness.</Text>{!!result.stdout&&<Text selectable style={styles.hint}>{result.stdout}</Text>}{!!result.stderr&&<Text selectable style={styles.error}>{result.stderr}</Text>}</View>}
  <Button label="Review and save as new document" disabled={locked||bytes===null||!validExportFilename(name)} onPress={save}/>
  {working?<Button label="Cancel document operation" onPress={cancel}/>:<Button label="Discard local workspace" disabled={disabled} onPress={clear}/>}
  {!!status&&<Text accessibilityLiveRegion="polite" style={styles.hint}>{status}</Text>}
  <Text style={styles.hint}>The workspace and review are not stored in AIR. Android providers may sync files you explicitly save to them. Approved model requests go to the configured online service.</Text>
 </View>;
}
