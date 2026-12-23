import {useCallback,useEffect,useRef,useState} from 'react';
import {AppState,Platform} from 'react-native';
import config from '../app.json';
import {origin} from './api';
import {checkAirUpdate} from './release-update.mjs';
const installed=config.expo.version;
export function useAirUpdate(){
 const [update,setUpdate]=useState(null),[status,setStatus]=useState('checking');
 const last=useRef(0),pending=useRef(null),mounted=useRef(true);
 const refresh=useCallback(async(force=false)=>{
  if(Platform.OS!=='android'||pending.current||(!force&&Date.now()-last.current<300000))return;
  last.current=Date.now();
  const ctl=new AbortController();pending.current=ctl;const timer=setTimeout(()=>ctl.abort(),10000);
  if(mounted.current)setStatus('checking');
  try{
   const result=await checkAirUpdate({origin,installed,signal:ctl.signal});
   if(mounted.current&&!ctl.signal.aborted){setUpdate(result);setStatus('ready')}
  }catch{
   if(mounted.current&&pending.current===ctl){setStatus('offline');setUpdate(null)}
  }finally{clearTimeout(timer);if(pending.current===ctl)pending.current=null}
 },[]);
 useEffect(()=>{
  mounted.current=true;
  if(Platform.OS!=='android')return;
  refresh(true);
  const sub=AppState.addEventListener('change',state=>{if(state==='active')refresh()});
  const timer=setInterval(()=>{if(AppState.currentState==='active')refresh()},300000);
  return()=>{mounted.current=false;pending.current?.abort();pending.current=null;clearInterval(timer);sub.remove()};
 },[refresh]);
 return {installed,update,status,refresh};
}
