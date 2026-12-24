import { box,card,h2,metric,metrics,page,notice,empty,muted,pill,row,btn,el,textarea,toast } from '../../core/ui.js';
function shopSellerReview(c){
 const stage=box();
 async function load(){
  const rows=await c.api('/api/store/admin/sellers');
  stage.replaceChildren(...rows.map(s=>{
   const confirm=el('input',{type:'checkbox'}),note=textarea('Review note (visible to seller; required for rejection or suspension)');
   const decision=async status=>{
    if(status==='approved'&&!confirm.checked)throw Error('Confirm that you manually verified the public business details and delivery coverage.');
    if(status!=='approved'&&!note.input.value.trim())throw Error('Add a reason for the seller.');
    await c.api('/api/store/admin/sellers/'+encodeURIComponent(s.owner),'PATCH',{status,revision:s.revision,note:note.input.value,...(status==='approved'?{verificationConfirmed:true}:{})});
    await load();toast('Seller review updated');
   };
   return card(row(h2(s.shopName),pill(s.status.toUpperCase())),muted(s.locality+' · '+s.postalCode),muted('Declared retailer delivery PINs: '+s.deliveryPins.join(', ')),s.publicAddress?el('p',{},'Proposed public commercial storefront: '+s.publicAddress):muted('No exact public address supplied.'),s.reviewNote?notice('Previous decision: '+s.reviewNote):null,
    notice('Do not approve private home addresses. Verify that the retailer is a legitimate business and can arrange its own delivery. Approval is not a payment or courier integration.'),
    note.node,el('label',{class:'field'},row(confirm,el('span',{},'I manually verified the shop identity, coverage and any public commercial storefront address.'))),
    row(s.status!=='approved'?btn('Approve seller',()=>decision('approved'),'primary'):null,s.status!=='rejected'&&s.status!=='approved'?btn('Reject application',()=>decision('rejected')):null,s.status!=='suspended'?btn('Suspend seller',()=>decision('suspended')):null));
  }),...(!rows.length?[empty('No seller applications')]:[]));
 }
 load().catch(e=>stage.replaceChildren(notice(e.message)));
 return page('Shop seller review','Restricted review of local retailer applications.',stage);
}
export default { id: 'admin', code: 'AD', name: 'VEYLQON Admin', color: '#94a3b8', description: 'Restricted system operations', sections: [['hub', 'System Overview', c => { const stage = box(); c.api('/api/admin/metrics').then(r => stage.replaceChildren(metrics(...Object.entries(r).map(([k, v]) => metric(k, String(v)))))).catch(e => stage.replaceChildren(notice(e.message))); return page('Administration', 'Restricted system metrics; no access to user private record content.', stage); }],['shop-sellers','Shop seller review',shopSellerReview]] };
