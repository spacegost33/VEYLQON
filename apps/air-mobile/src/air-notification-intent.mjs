// This path is reserved for private notification reply drafts. Never provide
// an incoming notification body or an outgoing literal draft to an AI model.
export function notificationIntent(raw){
 const text=String(raw||'').trim().replace(/^(?:(?:hey|hi|hello)\s+air|air)[,: ]+/i,'').replace(/^(?:please|could you|can you|would you)\s+/i,'');
 if(/^(?:show|open|review|read|list)\s+(?:my\s+)?(?:(?:whatsapp|telegram|instagram)\s+)?notifications?\b/i.test(text))return {kind:'open',body:''};
 if(!/^(?:reply|respond|answer)\b/i.test(text))return null;
 // Any explicit notification/app reply request, including unsupported variants,
 // stays local. A literal, bounded draft is optional; never choose a recipient.
 if(!/^reply\b/i.test(text)&&!/\b(?:notification|whatsapp|telegram|instagram|message|them|him|her)\b/i.test(text))return null;
 const match=text.match(/\b(?:saying|say|with(?: the message)?|that says)\s+([\s\S]+)$/i);
 const body=match?.[1]?.trim()||'';
 const safe=body.length<=500&&!/[\u0000-\u001f\u007f]/.test(body)?body:'';
 const instruction=match?text.slice(0,match.index):text;
 return {kind:'reply',body:/\b(?:formal(?:ly)?|professional(?:ly)?|official(?:ly)?)\b/i.test(instruction)?formalNotificationDraft(safe):safe};
}

// Optional styling is intentionally modest and local. It never invents
// recipient, facts, promises, signatures or a message body.
export function formalNotificationDraft(raw){
 const source=String(raw||'').trim();
 if(!source||source.length>500)return source;
 const sentence=source[0].toUpperCase()+source.slice(1);
 const styled=(/^(?:hello|dear|good (?:morning|afternoon|evening)|hi)\b/i.test(sentence)?'':'Hello,\n\n')+
  sentence+(/[.!?]$/.test(sentence)?'':'.')+(/\b(?:thank you|thanks)[.!]?$/i.test(sentence)?'':'\n\nThank you.');
 return styled.length<=500?styled:source;
}
