// The first-command routine is an explicit, non-executing enrollment rehearsal.
// These are public example phrases, not intercepted or stored command history.
const PRACTICE=Object.freeze({
 en:Object.freeze([
  'Hello AIR, tell me the current time and date today.',
  'AIR, help me plan a productive morning and describe the first step.',
  'AIR, explain how I can start planning my daily activities.',
  'AIR, give me a short briefing and a suggestion for my day.'
 ]),
 kn:Object.freeze([
  'ಹಲೋ ಏರ್, ಇಂದಿನ ಸಮಯ ಮತ್ತು ದಿನಾಂಕ ತಿಳಿಸು.',
  'ಏರ್, ನನ್ನ ಬೆಳಗಿನ ಕೆಲಸಗಳನ್ನು ಯೋಜಿಸಲು ಸಹಾಯ ಮಾಡು.',
  'ಏರ್, ನನ್ನ ದಿನಚರಿಯನ್ನು ಹೇಗೆ ಯೋಜಿಸಬಹುದು ಎಂದು ವಿವರಿಸು.',
  'ಏರ್, ನನ್ನ ದಿನಕ್ಕೆ ಒಂದು ಚಿಕ್ಕ ಸಲಹೆ ಮತ್ತು ಮಾಹಿತಿ ನೀಡು.'
 ]),
 hi:Object.freeze([
  'हेलो एयर, आज का समय और तारीख बताओ।',
  'एयर, मेरी सुबह के कामों की योजना बनाने में मदद करो।',
  'एयर, समझाओ कि मैं अपनी दिनचर्या की योजना कैसे बनाऊँ।',
  'एयर, आज के दिन के लिए एक छोटी जानकारी और सुझाव दो।'
 ])
});
export function initialVoicePrompt(language,step){
 if(!Number.isInteger(step)||step<1||step>4)return '';
 return PRACTICE[language]?.[step-1]||PRACTICE.en[step-1];
}
export function canStartInitialVoice({account,status,busy,disabled,foreground=true}={}){
 return typeof account==='string'&&account.length>0&&status?.available===true&&status?.packReady===true
   &&!busy&&!disabled&&foreground===true;
}
export function initialVoiceDisclosure(){
 return 'In this practice session, you can say four ordinary AIR commands in your own words. They are not executed and are not sent to a server. Confirm your Android device credentials first. Only after an independent voice match and your final confirmation will AIR save an encrypted numerical template on this device and require matching spoken commands. This experimental filter is not secure biometric authentication; copied or synthetic voices may still match. You can cancel at any time, and no ongoing conversation is used for enrollment.';
}
