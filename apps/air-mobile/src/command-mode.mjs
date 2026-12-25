// Display/read policy only; the native owner filter and Android action dispatcher
// remain the authority. No model output or UI boolean can invent a verified voice.
export const COMMAND_MODE_LABEL='Command Mode';
export const COMMAND_MODE_DISCLOSURE='Allow matching spoken commands to use only Android and VEYLQON abilities you permit separately. AIR verifies each command with your local enrolled voice; it cannot control every app or unlock your phone. Owner verification requires 2 GB reported RAM and at least 650 MB available; it is refused when memory is low. This experimental speaker filter may accept replayed or synthetic audio and is not secure authentication. Your device credential is required now. This preference is saved only for this signed-in account and device. You can disarm it any time.';
const validAccount=account=>typeof account==='string'&&/^https:\/\/[a-z0-9.-]+(?::\d+)?\|[A-Za-z0-9_-]{1,160}$/i.test(account)&&!account.endsWith('|local-device');
const bound=(account,status)=>validAccount(account)&&status?.account===account;
export function commandModeState(account,status){
 if(!bound(account,status))return Object.freeze({state:'locked',active:false,canActivate:false,reason:'Sign in and check owner voice availability.'});
 if(status.available!==true)return Object.freeze({state:'locked',active:false,canActivate:false,reason:'Owner speaker verification requires the private research build.'});
 if(status.packReady!==true)return Object.freeze({state:'setup',active:false,canActivate:false,reason:'Import the verified owner model pack in Voice settings.'});
 if(status.status!=='enrolled'||status.enabled!==true)return Object.freeze({state:'setup',active:false,canActivate:false,reason:'Learn and require your owner voice using Voice settings.'});
 return Object.freeze({state:status.commandMode===true?'active':'ready',active:status.commandMode===true,canActivate:true,reason:status.commandMode===true?'Matching voice required; individual permissions still apply.':'Confirm your device credential to enter Command Mode.'});
}
// Manual control survives on the standard build, but spoken phone/service
// actions must originate from a fresh native-matched turn in Command Mode.
// An unverified speaker cannot silently cross into manual mode.
export function commandActionGate({account,expectedAccount,status,voiceTurn,verifiedOwner,foreground,ownerTest}={}){
 const deny=reason=>Object.freeze({allowed:false,reason});
 if(account!==expectedAccount||!bound(account,status)||foreground!==true)return deny('Account or foreground session changed. No action ran.');
 if(voiceTurn===true){
  if(verifiedOwner!==true)return deny('Owner voice was not verified. No action ran.');
  if(!commandModeState(account,status).active)return deny('Enable Command Mode with your enrolled owner voice before using this action.');
  return Object.freeze({allowed:true,reason:''});
 }
 if(voiceTurn!==false)return deny('No direct user input. No action ran.');
 if(ownerTest!==false||status.enabled!==false||status.commandMode!==false)return deny('This owner-protected session accepts only matching spoken commands in Command Mode.');
 return Object.freeze({allowed:true,reason:''});
}
