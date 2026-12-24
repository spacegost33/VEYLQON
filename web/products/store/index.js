import {el,box,row,card,btn,h2,muted,metric,metrics,input,select,textarea,page,notice,empty,toast,simpleForm,money,modal,pill} from '../../core/ui.js';
import {recordList} from '../../core/records.js';
import {categories,productKinds,catalogFilter,cartSummary,eligible,margin,marketVisible,fulfillmentLabel} from '../../core/store-model.js';

const blocked=()=>notice('Free digital checkout is active. Paid checkout and real fulfillment are not connected yet. VEYLQON is not a delivery service: local retailers arrange their own delivery; dropship suppliers will ship directly after authorized integration.');
const rating=l=>Number(l.review_count)?Number(l.rating).toFixed(1)+' / 5 · '+l.review_count+' reviews':'No reviews yet';
const cover=l=>el('div',{class:'market-cover'},el('span',{},l.kind==='Digital'?'DIGITAL':l.fulfillment==='local_retailer'?'LOCAL RETAILER':l.fulfillment==='supplier_direct'?'SUPPLIER DIRECT':'PHYSICAL'),el('strong',{},l.title.slice(0,2).toUpperCase()));
const stockText=l=>l.kind==='Digital'?null:muted(l.stock==null?'Stock not confirmed':l.stock===0?'Out of stock':'Seller-reported stock: '+l.stock);
const localDetails=(l,detail=false)=>l.fulfillment==='local_retailer'?box(muted([l.locality,l.postal_code].filter(Boolean).join(' · ')),detail&&l.public_address?muted('Public commercial storefront: '+l.public_address):null,detail&&l.deliveryPins?.length?muted('Seller-declared delivery PINs: '+l.deliveryPins.join(', ')):null):null;
async function save(c,kind,l){if(c.get(kind).some(w=>w.listing===l.id)){toast('Already saved');return;}await c.create(kind,{title:l.title,listing:l.id});toast('Saved');}
function productActions(c,l){return row(btn('Wishlist',()=>save(c,'ns.wishlist',l),'small'),l.owner===c.user.id?muted('Your listing'):l.stock===0&&l.kind!=='Digital'?muted('Out of stock'):btn('Add to cart',()=>save(c,'ns.cart',l),'primary small'));}
function details(c,l){
 const stage=box(),controls=box(),d=modal(l.title,box(cover(l),muted(l.seller+' · '+fulfillmentLabel(l)+' · '+(l.category||'Other')),localDetails(l,true),el('p',{class:'pre'},l.description),el('strong',{class:'market-price'},money(l.price/100)),muted(rating(l)),stockText(l),productActions(c,l),blocked(),h2('Customer reviews'),stage,controls));
 const url='/api/store/listings/'+l.id+'/reviews';
 async function load(){
  const [reviews,orders]=await Promise.all([c.api(url),c.api('/api/store/orders')]);
  stage.replaceChildren(...reviews.map(r=>card(el('strong',{},r.rating+' / 5'),muted('Recorded free download'+(r.mine?' · Your review':'')),el('p',{class:'pre'},r.body))),...(!reviews.length?[empty('No reviews yet')]:[]));
  controls.replaceChildren();
  if(orders.some(o=>o.listing===l.id&&o.buyer===c.user.id&&o.status==='Free download')){
   const mine=reviews.find(r=>r.mine),score=select('Rating',['1','2','3','4','5'],String(mine?.rating||5)),comment=textarea('Review',mine?.body||'');
   controls.append(card(simpleForm([score,comment],async()=>{await c.api(url,'POST',{rating:Number(score.input.value),body:comment.input.value});await load();toast('Review saved');},'Save review'),mine?btn('Remove my review',async()=>{await c.api(url,'DELETE');await load();}):null));
  }
 }
 load().catch(e=>stage.append(notice(e.message)));return d;
}
function productCard(c,l){return card(cover(l),row(pill(l.category||'Other'),muted(fulfillmentLabel(l))),h2(l.title),muted(l.seller),localDetails(l),el('p',{class:'store-description'},l.description),el('strong',{class:'market-price'},money(l.price/100)),stockText(l),muted(rating(l)),row(btn('Details',()=>details(c,l),'small'),productActions(c,l)));}
function market(c){
 const search=input('Search products','search'),kind=select('Product type',['All',...productKinds],'All'),cat=select('Category',['All',...categories],'All'),sort=select('Sort',['Newest','Price low to high','Price high to low','Top rated']),stage=el('div',{class:'market-grid',style:{gridTemplateColumns:'repeat(auto-fit,minmax(min(270px,100%),1fr))'}}),count=muted('Loading catalog…');
 const pin=input('Delivery or shop PIN code','text','',{inputmode:'numeric',maxLength:6,placeholder:'560083'}),locality=input('Shop locality (exact match)','text','',{placeholder:'Bannerghatta'}),scope=muted('All published products');
 let list=[],free=false,loadId=0;
 const only=btn('Free downloads',()=>{free=!free;only.textContent=free?'Show all prices':'Free downloads';paint();},'small');
 function paint(){
  const found=catalogFilter(list,{query:search.input.value,kind:kind.input.value,category:cat.input.value,sort:sort.input.value,free});
  count.textContent=found.length+' products';stage.replaceChildren(...found.map(l=>productCard(c,l)),...(!found.length?[empty('No matching products')]:[]));
 }
 async function load(nearby=false){
  const id=++loadId,params=new URLSearchParams();
  if(nearby){
   const p=pin.input.value.trim(),l=locality.input.value.trim();if(!p&&!l)throw Error('Enter a PIN code or locality');
   if(p&&!/^[1-9][0-9]{5}$/.test(p))throw Error('Enter a valid six-digit Indian PIN code');
   if(p)params.set('pin',p);if(l)params.set('locality',l);
  }
  stage.replaceChildren(notice('Loading products…'));
  try{const data=await c.api('/api/store/listings'+(params.size?'?'+params:''));if(id!==loadId)return;list=data;scope.textContent=nearby?'Approved retailers matching your entered area (shop or declared delivery coverage); no distance or live delivery promise.':'All published products';free=false;only.textContent='Free downloads';kind.input.value='All';paint();}
  catch(e){if(id===loadId){list=[];count.textContent='Catalog unavailable';stage.replaceChildren(notice(e.message));}throw e;}
 }
 for(const x of [search,kind,cat,sort]){x.input.oninput=paint;x.input.onchange=paint;}
 load().catch(()=>{});
 return page('Discover your next find','Shop local. Discover digital products. Explore VEYLQON supplier-direct listings.',
  el('section',{class:'card store-banner'},h2('Your neighborhood, in one Shop.'),muted('Find approved local retailers using your own PIN or locality. No GPS or customer street address required.'),row(btn('Cart',()=>c.go('store','cart'),'primary'),btn('Wishlist',()=>c.go('store','wishlist')),btn('Seller Center',()=>c.go('store','seller')))),
  card(h2('Find nearby retailers'),row(pin.node,locality.node),row(btn('Find nearby',()=>load(true),'primary'),btn('Show all',()=>{pin.input.value='';locality.input.value='';return load();})),scope),
  card(el('div',{class:'store-filters'},search.node,kind.node,cat.node,sort.node),row(only,count)),stage,blocked());
}
function cart(c){
 const stage=box();
 async function paint(){
  const list=await c.api('/api/store/listings'),s=cartSummary(c.get('ns.cart'),list,c.user.id);
  stage.replaceChildren(metrics(metric('Catalog total',money(s.total/100)),metric('Free downloads available',s.available),metric('Unavailable',s.unavailable)),...s.entries.map(({record:r,listing:l})=>card(h2(l?.title||r.title),muted(l?fulfillmentLabel(l)+' · '+money(l.price/100):'Unavailable'),l?stockText(l):null,row(btn('Remove',async()=>{await c.trash(r);await paint();},'small'),l?btn('Details',()=>details(c,l),'small'):null,eligible(l,c.user.id)?btn('Get free download',async()=>{await c.api('/api/store/orders','POST',{listing:l.id});await c.trash(r);toast('Download available in Orders');await paint();},'primary'):muted('Checkout not activated')))),...(!s.entries.length?[empty('Your cart is empty')]:[]));
 }
 paint().catch(e=>stage.append(notice(e.message)));return page('Shopping cart','Review your saved products. Catalog total is not a payment request.',stage,btn('Continue shopping',()=>c.go('store'),'primary'),blocked());
}
function wishlist(c){
 const stage=box();
 async function paint(){
  const list=await c.api('/api/store/listings'),saved=c.get('ns.wishlist');
  stage.replaceChildren(...saved.map(r=>{const l=list.find(x=>x.id===r.listing&&marketVisible(x));return card(h2(l?.title||r.title),muted(l?fulfillmentLabel(l)+' · '+money(l.price/100):'Listing unavailable'),row(btn('Remove',async()=>{await c.trash(r);await paint();},'small'),l?btn('Details',()=>details(c,l),'small'):null,l&&l.owner!==c.user.id?btn('Add to cart',()=>save(c,'ns.cart',l),'primary small'):null));}),...(!saved.length?[empty('No saved products')]:[]));
 }
 paint().catch(e=>stage.append(notice(e.message)));return page('Wishlist','Save products from the shared marketplace.',stage);
}
function checkField(label){const n=el('input',{type:'checkbox'});return {input:n,node:el('label',{class:'field'},row(n,el('span',{},label)))};}
function profileForm(c,p,reload){
 const shop=input('Public shop name','text',p?.shopName||'',{required:true,maxLength:100}),local=input('Shop locality','text',p?.locality||'',{required:true,maxLength:100}),pin=input('Store PIN code','text',p?.postalCode||'',{required:true,inputmode:'numeric',maxLength:6}),pins=input('PIN codes where retailer can deliver (comma separated)','text',p?.deliveryPins?.join(', ')||'',{required:true}),address=input('Public commercial storefront address (optional)','text',p?.publicAddress||'',{maxLength:200}),confirm=checkField('I confirm any entered address is an already-public commercial storefront, not a home or private address.');
 if(p?.status==='suspended')return notice('Your seller account is suspended. An administrator must review it before you can submit or publish.');
 return box(notice('Local retailers arrange delivery to the customer themselves. Only approved store profiles appear in the catalog. New or updated details require review. Do not enter buyer, home or private contact information.'),
  simpleForm([shop,local,pin,pins,address,confirm],async()=>{
   await c.api('/api/store/seller-profile','POST',{shopName:shop.input.value,locality:local.input.value,postalCode:pin.input.value,deliveryPins:pins.input.value.split(',').map(x=>x.trim()).filter(Boolean),publicAddress:address.input.value,publicAddressConfirmed:confirm.input.checked});await reload();toast('Seller application submitted for review');
  },p?'Submit updated application':'Apply as local retailer'));
}
function listingForm(c,l,saveAction,seller){
 const options=['Digital',...(seller?.profile?.status==='approved'?['Physical']:[]),...(seller?.platformSeller?['Dropshipping']:[])];if(l&&!options.includes(l.kind))options.push(l.kind);
 const title=input('Product name','text',l?.title||'',{required:true,maxLength:160}),desc=textarea('Description',l?.description||''),kind=select('Product type',options,l?.kind||'Digital'),cat=select('Category',categories,l?.category||'Other'),price=input('Price (₹)','number',String((l?.price||0)/100),{min:0,step:'.01',required:true}),stock=input('Reported stock (required for local retailer)','number',l?.stock==null?'':String(l.stock),{min:0,step:1}),file=select('Digital file',[{label:'None',value:''},...(c.files||[]).filter(x=>x.owned).map(x=>({label:x.name,value:x.id}))]);kind.input.disabled=!!l;
 function adapt(){stock.input.required=kind.input.value==='Physical';stock.input.disabled=kind.input.value==='Digital';file.input.disabled=kind.input.value!=='Digital';}
 kind.input.onchange=adapt;adapt();
 return simpleForm([title,desc,kind,cat,price,stock,...(l?[]:[file])],async()=>{
  const b={title:title.input.value,description:desc.input.value,category:cat.input.value,price:Number(price.input.value),stock:stock.input.value===''?null:Number(stock.input.value)};
  if(!l)Object.assign(b,{kind:kind.input.value,...(kind.input.value==='Digital'?{file:file.input.value}:{})});await saveAction(b);
 },l?'Save changes':'Publish product');
}
function seller(c){
 const stage=box(),status=box();
 async function load(){
  const [list,orders,info]=await Promise.all([c.api('/api/store/listings'),c.api('/api/store/orders'),c.api('/api/store/seller-profile')]),mine=list.filter(x=>x.owner===c.user.id),p=info.profile;
  status.replaceChildren(card(h2('Local retailer account'),p?row(pill(p.status.toUpperCase()),muted(p.shopName+' · '+p.locality+' · '+p.postalCode)):muted('No local retailer application yet.'),p?.reviewNote?notice(p.reviewNote):null,profileForm(c,p,load)));
  stage.replaceChildren(metrics(metric('Published listings',mine.filter(marketVisible).length),metric('Free downloads',orders.filter(x=>x.seller===c.user.id&&x.status==='Free download').length)),
   card(h2('Publish a product'),muted('Digital files use existing free checkout. Physical products require an approved local retailer account. Supplier-direct listings are restricted to VEYLQON operators.'),listingForm(c,null,async b=>{await c.api('/api/store/listings','POST',b);await load();toast('Listing published');},info)),
   card(h2('Your listings'),...mine.map(x=>card(row(h2(x.title),pill(marketVisible(x)?'Published':x.active?'Hidden · review or activation required':'Unpublished')),muted(fulfillmentLabel(x)+' · '+money(x.price/100)+' · '+(x.category||'Other')),stockText(x),row(btn('Edit',()=>{const d=modal('Edit listing',listingForm(c,x,async b=>{await c.api('/api/store/listings/'+x.id,'PATCH',b);d.close();await load();toast('Listing updated');},info));}),btn(marketVisible(x)?'Unpublish':'Publish / activate',async()=>{await c.api('/api/store/listings/'+x.id,'PATCH',{active:!marketVisible(x)});await load();},'small')))),...(!mine.length?[empty('No listings yet')]:[])));
 }
 load().catch(e=>stage.replaceChildren(notice(e.message)));return page('Seller Center','Manage your catalog and local retailer application.',status,stage,blocked());
}
function orders(c){
 const stage=box(),filter=select('Order type',['All','Purchases','Sales'],'All');let list=[];
 function paint(){const rows=list.filter(r=>filter.input.value==='All'||(filter.input.value==='Purchases'?r.buyer===c.user.id:r.seller===c.user.id));stage.replaceChildren(...rows.map(r=>card(h2(r.title),muted(r.status+' · '+money(r.price/100)),muted((r.buyer===c.user.id?'Purchase':'Sale')+' · '+new Date(r.created).toLocaleDateString()),r.buyer===c.user.id&&r.download_file?el('a',{class:'btn primary',href:'/api/files/'+encodeURIComponent(r.download_file)},'Download file'):null)),...(!rows.length?[empty('No orders yet')]:[]));}
 filter.input.onchange=paint;c.api('/api/store/orders').then(rows=>{list=rows;paint();}).catch(e=>stage.append(notice(e.message)));return page('Orders & digital library','Only completed free digital orders are created today. No fake shipping status or buyer address is collected.',filter.node,stage,blocked());
}
export default {id:'store',code:'NS',name:'VEYLQON Shop',color:'#facc15',description:'Local retailers, supplier-direct and digital products',sections:[['hub','Marketplace',market],['cart','Shopping cart',cart],['seller','Seller Center',seller],['orders','Orders & downloads',orders],['wishlist','Wishlist',wishlist],['suppliers','Suppliers',c=>page('Supplier Center','Private supplier details and sourcing agreements.',recordList(c,'ns.suppliers'))],['dropship','Dropshipping',c=>page('Supplier-direct sourcing','Manual supplier stock, cost and margins.',recordList(c,'ns.products',{detail:r=>{const m=margin(r);return muted('Estimated profit: '+money(m.profit/100)+(m.percent===null?'':' · '+m.percent.toFixed(1)+'% margin'));}}),notice('Automatic supplier orders and direct dispatch to confirmed customer addresses require authorized supplier integrations. VEYLQON does not operate delivery drivers.'))]]};
