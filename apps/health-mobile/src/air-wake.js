import {mineralPaint,mineralObject} from './theme.mjs';
import React,{useEffect,useRef,useState} from 'react';
import {NativeModules,NativeEventEmitter,PermissionsAndroid,Platform,Pressable,Text,View,AppState} from 'react-native';
const bridge=Platform.OS==='android'?NativeModules.AirWake:null;
export function stopAirWake(){return bridge?.stop().catch(()=>{});}
export function useAirWake({enabled,onWake,onError}){
	const latest=useRef({enabled,onWake,onError});latest.current={enabled,onWake,onError};
	useEffect(()=>{
		if(!bridge)return;
		const emitter=new NativeEventEmitter(bridge);
		const wake=emitter.addListener('AirWakeDetected',()=>{
			if(latest.current.enabled&&AppState.currentState==='active')latest.current.onWake?.();
		});
		const error=emitter.addListener('AirWakeError',message=>latest.current.onError?.(message));
		return()=>{wake.remove();error.remove();stopAirWake();};
	},[]);
	useEffect(()=>{if(!enabled)stopAirWake();},[enabled]);
}
export function AirWakeSettings({enabled=true}){
	const [mode,setMode]=useState('off'),[busy,setBusy]=useState(false),[error,setError]=useState('');
	useEffect(()=>{
		if(!bridge)return;
		const events=new NativeEventEmitter(bridge);
		let live=true;
		bridge.status().then(s=>{if(live)setMode(s)}).catch(()=>{});
		const sub=events.addListener('AirWakeState',setMode);
		const failure=events.addListener('AirWakeError',setError);
		return()=>{live=false;sub.remove();failure.remove();};
	},[]);
	async function choose(next){
		if(!bridge||busy)return;
		setError('');setBusy(true);
		try{
			if(next==='off'){await bridge.stop();setMode('off');return;}
			if(mode!=='off')throw Error('Select Off first, then enable your new mode.');
			if(!enabled||AppState.currentState!=='active')throw Error('Open Health while signed in to enable wake detection.');
			const mic=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
			if(mic!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Microphone access was not granted.');
			if(Platform.Version>=33){
				const notify=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
				if(notify!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Notifications are required for a visible wake microphone indicator.');
			}
			if(AppState.currentState!=='active')throw Error('Return to the app before enabling wake.');
			await bridge.start(next);
		}catch(e){setError(e.message||'Could not enable wake detection.');setMode('off');}
		finally{setBusy(false);}
	}
	return <View style={{padding:12,gap:8}}>
		<Text style={{color:mineralPaint("#E7EFF0","color"),fontWeight:'700'}}>AIR wake word</Text>
		<Text style={{color:mineralPaint("#AAAEC0","color")}}>Say Hello AIR or Hey AIR. Local keyword detection processes transient audio without storing or uploading it. Wake mode turns off after activation, app close, or reboot. Re-enable when wanted.</Text>
		{!bridge?<Text style={{color:mineralPaint("#AAAEC0","color")}}>Offline wake engine is not included in this build. Tap to speak is available.</Text>:<>
			{[['off','Off'],['in_app','Only while this app is open'],['background','Background (visible microphone notification)']].map(([key,label])=>
				<Pressable key={key} accessibilityRole="button" accessibilityState={{selected:mode===key,disabled:busy||!enabled}} disabled={busy||!enabled||mode===key} onPress={()=>choose(key)} style={{padding:11,borderRadius:10,backgroundColor:mode===key?mineralPaint("#346B68","background"):mineralPaint("#263238","background")}}><Text style={{color:mineralPaint("#FFFFFF","color")}}>{label}</Text></Pressable>)}
			<Text style={{color:mineralPaint("#AAAEC0","color")}}>Background helps find AIR with the screen locked. Tap its wake notification to open AIR, then speak the request. In-app detection opens AIR. This does not authorize any workout or plan action.</Text>
		</>}
		{!!error&&<Text accessibilityLiveRegion="polite" style={{color:mineralPaint("#FFD0D4","color")}}>{error}</Text>}
	</View>;
}
