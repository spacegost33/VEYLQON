import PasswordInput from './src/password-input';
import {openAIR} from '../shared/air-client';
import BookvynWorkspace from './src/BookvynWorkspace';
import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,Image,Linking,Modal,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {origin,request,signIn,restoreSession,canShop,nearbyPath,marketVisible,freeDigital,fulfillmentLabel,allowedKinds,sellerPayload} from './src/shop-api.mjs';

const web='https://veylqon.pages.dev/';
const C={bg:'#fcfaf5',card:'#fffefa',ink:'#263b48',muted:'#65747b',green:'#b65d44',soft:'#f3e8de',line:'#e6ded2',alert:'#9b492c'};
const CACHE='veylqon.shop.session.v1';
const money=value=>'₹'+(Number(value||0)/100).toFixed(2);
const compactSession=s=>({origin:s.origin,token:s.token,expires:s.expires,user:{id:s.user.id,emailRequired:s.user.emailRequired,emailVerified:s.user.emailVerified}});
function Button({title,onPress,disabled=false,secondary=false}){
 return <Pressable accessibilityRole="button" disabled={disabled} style={[styles.button,secondary&&styles.secondary,disabled&&styles.disabled]} onPress={onPress}><Text style={[styles.buttonLabel,secondary&&styles.secondaryLabel]}>{title}</Text></Pressable>;
}
function Field({label,value,onChangeText,placeholder,keyboardType='default',secureTextEntry=false,maxLength,multiline=false,visibilityKey}){
 return <View style={styles.field}><Text style={styles.label}>{label}</Text><PasswordInput visibilityKey={visibilityKey} accessibilityLabel={label} style={[styles.input,multiline&&{minHeight:88,textAlignVertical:'top'}]} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.muted} keyboardType={keyboardType} secureTextEntry={secureTextEntry} autoCapitalize="none" maxLength={maxLength} multiline={multiline}/></View>;
}
function Panel({children}){return <View style={styles.panel}>{children}</View>;}
function Heading({children}){return <Text style={styles.h2}>{children}</Text>;}
function Sub({children}){return <Text style={styles.sub}>{children}</Text>;}
function Notice({children}){return <Text style={styles.notice}>{children}</Text>;}
function Choice({title,onPress,active}){return <Pressable accessibilityRole="button" accessibilityState={{selected:active}} onPress={onPress} style={[styles.chip,active&&styles.chipActive]}><Text style={[styles.chipText,active&&styles.chipTextActive]}>{title}</Text></Pressable>;}
function Checkbox({checked,onPress,title}){return <Pressable accessibilityRole="checkbox" accessibilityState={{checked}} style={styles.check} onPress={onPress}><Text style={styles.checkIcon}>{checked?'☑':'☐'}</Text><Text style={[styles.sub,{flex:1}]}>{title}</Text></Pressable>;}
function Empty({children}){return <View style={styles.empty}><Sub>{children}</Sub></View>;}
const blocked='Free digital downloads only. Paid checkout, supplier dispatch and retailer fulfillment are not connected. VEYLQON does not operate delivery services.';
function AuthScreen({session,onSession,onSignOut,loading,error,onRetry}){
 const [id,setId]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function perform(action){if(busy)return;setBusy(true);setMessage('');try{await action();}catch(e){setMessage(e.message);}finally{setBusy(false);}}
 return <SafeAreaView style={styles.screen}><ScrollView contentContainerStyle={styles.auth}><Image source={require('./assets/icon.png')} style={styles.logo} /><Text style={styles.brand}>Bookvyn</Text><Sub>by VEYLQON</Sub><Text style={styles.title}>Find your next favourite.</Text><Sub>Discover original designs, supplier-direct products and rewards on a single account.</Sub>
 {loading?<ActivityIndicator color={C.green} size="large"/>:error?<Panel><Notice>{error}</Notice><Button title="Retry connection" onPress={onRetry}/><Button title="Clear session and sign in" secondary onPress={onSignOut}/></Panel>:session?<Panel><Heading>Verify your email</Heading><Sub>Verification is required before accessing Shop features.</Sub><Button title="Send verification code" disabled={busy} onPress={()=>perform(async()=>{await request('/api/auth/send-verification-code',{token:session.token,method:'POST',body:{}});setMessage('Check your VEYLQON email for the verification code.');})}/><Field label="Six-digit verification code" value={code} onChangeText={setCode} keyboardType="numeric" maxLength={6}/><Button title="Verify and continue" disabled={busy||!/^[0-9]{6}$/.test(code)} onPress={()=>perform(async()=>{await request('/api/auth/verify-code',{token:session.token,method:'POST',body:{code}});const fresh=await restoreSession(session);if(!fresh||!canShop(fresh))throw Error('Verification is not confirmed yet.');await onSession(fresh);})}/><Button title="Sign out" secondary onPress={onSignOut}/></Panel>:<Panel><Heading>Sign in to Bookvyn</Heading><Field label="Email, username or phone" value={id} onChangeText={setId}/><Field visibilityKey={id} label="Password" value={password} onChangeText={setPassword} secureTextEntry/><Button title={busy?'Signing in…':'Sign in'} disabled={busy||!id.trim()||!password} onPress={()=>perform(async()=>{const next=await signIn(id.trim(),password);setPassword('');await onSession(next);})}/><Button title="Create or recover account on website" secondary onPress={()=>Linking.openURL(web)}/></Panel>}
 {message?<Notice>{message}</Notice>:null}
 </ScrollView></SafeAreaView>;
}
function ListingCard({item,onOpen}){return <Pressable accessibilityRole="button" onPress={()=>onOpen(item)} style={styles.product}><View style={styles.cover}><Text style={styles.coverMark}>{item.kind==='Digital'?'↗':item.fulfillment==='local_retailer'?'⌂':'◫'}</Text><Sub>{item.kind==='Digital'?'DIGITAL':item.fulfillment==='local_retailer'?'LOCAL':'SUPPLIER'}</Sub></View><View style={styles.productText}><Text style={styles.productName}>{item.title}</Text><Sub>{item.seller}</Sub><Sub>{fulfillmentLabel(item)}</Sub>{item.locality?<Sub>{item.locality} · {item.postal_code}</Sub>:null}<Text style={styles.price}>{money(item.price)}</Text>{item.kind!=='Digital'?<Sub>{item.stock===null?'Stock not confirmed':item.stock===0?'Out of stock':item.stock+' reported in stock'}</Sub>:null}</View></Pressable>;}
function ProfileEditor({info,onSubmit,busy}){
 const p=info?.profile;
 const initial=()=>({shopName:p?.shopName||'',locality:p?.locality||'',postalCode:p?.postalCode||'',deliveryPins:p?.deliveryPins?.join(', ')||'',publicAddress:p?.publicAddress||'',publicAddressConfirmed:false});
 const [form,setForm]=useState(initial);
 useEffect(()=>{setForm(initial());},[p?.revision]);
 const field=(k,label,extra={})=><Field label={label} value={form[k]} onChangeText={v=>setForm(old=>({...old,[k]:v}))} {...extra}/>;
 return <Panel><Heading>Local retailer account</Heading><Sub>{p?'Status: '+p.status.toUpperCase():'Apply to join as a local retailer.'}</Sub>{p?.reviewNote?<Notice>{p.reviewNote}</Notice>:null}<Sub>Retailers arrange delivery directly to customer addresses after future checkout integration. A valid store PIN and seller-declared delivery PINs are required; no buyer address is collected here.</Sub>
 {p?.status==='suspended'?<Notice>Contact the administrator for review. Seller applications and listings cannot be reactivated while suspended.</Notice>:<>
 {field('shopName','Public shop name',{maxLength:100})}{field('locality','Shop locality',{maxLength:100})}{field('postalCode','Store PIN code',{maxLength:6,keyboardType:'numeric'})}{field('deliveryPins','Delivery PIN codes, comma-separated')}{field('publicAddress','Public commercial storefront address (optional)',{maxLength:200})}
 <Checkbox checked={form.publicAddressConfirmed} title="Any entered address is an already-public commercial shop, not a home or private address." onPress={()=>setForm(old=>({...old,publicAddressConfirmed:!old.publicAddressConfirmed}))}/>
 <Notice>Approval is required. Editing approved store details temporarily hides retailer listings until re-reviewed.</Notice>
 <Button title={p?'Submit updated application':'Apply as retailer'} disabled={busy||!form.shopName.trim()||!form.locality.trim()||!!form.publicAddress.trim()&&!form.publicAddressConfirmed} onPress={()=>onSubmit(()=>sellerPayload(form))}/>
 </>}
 </Panel>;
}
function ListingEditor({info,files,item,onSave,busy}){
 const choices=allowedKinds(info),[kind,setKind]=useState(item?.kind||'Digital'),[title,setTitle]=useState(item?.title||''),[description,setDescription]=useState(item?.description||''),[price,setPrice]=useState(item?String(item.price/100):'0'),[stock,setStock]=useState(item?.stock!=null?String(item.stock):''),[file,setFile]=useState('');
 return <Panel><Heading>{item?'Edit product':'Publish product'}</Heading>{!item?<View style={styles.row}>{choices.map(k=><Choice key={k} title={k==='Physical'?'Local retailer':k==='Dropshipping'?'Supplier-direct':k} active={kind===k} onPress={()=>setKind(k)}/>)}</View>:<Sub>{fulfillmentLabel(item)}</Sub>}
 <Field label="Product name" value={title} onChangeText={setTitle} maxLength={160}/><Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={3000}/><Field label="Price (INR)" value={price} onChangeText={setPrice} keyboardType="decimal-pad"/>
 {kind!=='Digital'?<Field label="Available stock (required for local retailer)" value={stock} onChangeText={setStock} keyboardType="number-pad"/>:!item?<View><Sub>Choose an existing owned digital file.</Sub>{files.length?files.map(f=><Choice key={f.id} title={f.name} active={f.id===file} onPress={()=>setFile(f.id)}/>):<Empty>Upload a file using your VEYLQON web workspace first.</Empty>}</View>:null}
 <Button title={item?'Save changes':'Publish product'} disabled={busy||!title.trim()||!description.trim()||!price.trim()||kind==='Digital'&&!item&&!file||kind==='Physical'&&!stock.trim()} onPress={()=>onSave(()=>{
  if(!/^\d+(\.\d{1,2})?$/.test(price.trim()))throw Error('Enter a valid price with at most two decimals.');
  if(stock.trim()&&!/^\d+$/.test(stock.trim()))throw Error('Stock must be a whole number.');
  const data={title:title.trim(),description:description.trim(),price:Number(price),stock:kind==='Digital'||!stock.trim()?null:Number(stock)};
  return item?data:{...data,kind,category:'Other',...(kind==='Digital'?{file}:{})};
 })}/>
 </Panel>;
}
function Workspace({session,onSignOut,onExpired}){
 const api=(path,method='GET',body)=>request(path,{token:session.token,method,body});
 const [tab,setTab]=useState('Discover'),[catalog,setCatalog]=useState([]),[local,setLocal]=useState(null),[saved,setSaved]=useState([]),[orders,setOrders]=useState([]),[info,setInfo]=useState(null),[files,setFiles]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[search,setSearch]=useState(''),[pin,setPin]=useState(''),[place,setPlace]=useState(''),[kind,setKind]=useState('All'),[selected,setSelected]=useState(null),[editing,setEditing]=useState(null);
 const working=useRef(false),mounted=useRef(true);
 useEffect(()=>()=>{mounted.current=false;},[]);
 async function perform(action){
  if(working.current)return;working.current=true;setBusy(true);setMessage('');
  try{await action();}catch(e){if(e.status===401){onExpired();return;}if(mounted.current)setMessage(e.message||'Request failed.');}finally{working.current=false;if(mounted.current)setBusy(false);}
 }
 async function load(){
  const data=await Promise.all([api('/api/store/listings'),api('/api/store/saved'),api('/api/store/orders'),api('/api/store/seller-profile')]);
  if(!mounted.current)return;setCatalog(data[0]);setSaved(data[1]);setOrders(data[2]);setInfo(data[3]);
 }
 useEffect(()=>{perform(load);},[]);
 const visible=(local===null?catalog:local).filter(marketVisible).filter(x=>(kind==='All'||kind===x.kind)&&[x.title,x.description,x.seller,x.locality,x.postal_code].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 const own=catalog.filter(x=>x.owner===session.user.id);
 function save(item,type){return perform(async()=>{if(saved.some(x=>x.kind===type&&x.listing===item.id)){setMessage('Already saved.');return;}await api('/api/records','POST',{kind:type,data:{listing:item.id,title:item.title}});await load();setMessage(type==='ns.cart'?'Added to cart.':'Saved to wishlist.');});}
 function remove(record){return perform(async()=>{await api('/api/records/'+record.id,'PATCH',{revision:record.revision,deleted:true});await load();});}
 function download(item,record){return perform(async()=>{await api('/api/store/orders','POST',{listing:item.id});try{if(record)await api('/api/records/'+record.id,'PATCH',{revision:record.revision,deleted:true});}catch{}await load();setMessage('Free digital order recorded. Open Orders to locate your digital library.');setTab('Orders');});}
 function navigate(next){setTab(next);setMessage('');if(next==='Seller')perform(async()=>{await load();const list=await api('/api/store/digital-files');if(mounted.current)setFiles(list);});}
 function savedView(type){return saved.filter(x=>x.kind===type).map(r=>{const item=catalog.find(x=>x.id===r.listing&&marketVisible(x));return <Panel key={r.id}><Heading>{item?.title||r.title}</Heading><Sub>{item?fulfillmentLabel(item)+' · '+money(item.price):'Listing unavailable'}</Sub><View style={styles.row}><Button title="Remove" secondary disabled={busy} onPress={()=>remove(r)}/>{item?<Button title="Details" secondary onPress={()=>setSelected(item)}/>:null}{type==='ns.cart'&&freeDigital(item,session.user.id)?<Button title="Get free digital item" disabled={busy} onPress={()=>download(item,r)}/>:null}</View></Panel>;});}
 function submitListing(item,factory){return perform(async()=>{await api('/api/store/listings'+(item?'/'+item.id:''),item?'PATCH':'POST',factory());await load();setEditing(null);setMessage('Product saved.');});}
 return <SafeAreaView style={styles.screen}><StatusBar barStyle="dark-content"/><View style={styles.header}><View style={{flex:1}}><Text style={styles.brand}>Bookvyn</Text><Sub>by VEYLQON</Sub><Text style={styles.headerTitle}>{tab}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Open central AIR" onPress={openAIR}><Image source={require('../air-mobile/assets/icon.png')} style={styles.headerIcon}/></Pressable><Image source={require('./assets/icon.png')} style={styles.headerIcon}/></View>
 <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
 {busy?<ActivityIndicator color={C.green}/>:null}{message?<Notice>{message}</Notice>:null}
 {tab==='Discover'?<>
 <View style={styles.hero}><Text style={styles.heroTitle}>Closer to your neighborhood.</Text><Text style={styles.heroSub}>Discover approved local retailers and explore the wider VEYLQON catalog.</Text></View>
 <Panel><Heading>Find local retailers</Heading><Field label="Delivery or store PIN" value={pin} onChangeText={setPin} keyboardType="numeric" maxLength={6} placeholder="560083"/><Field label="Shop locality (exact match)" value={place} onChangeText={setPlace} placeholder="Bannerghatta"/><View style={styles.row}><Button title="Find nearby" disabled={busy||!pin.trim()&&!place.trim()} onPress={()=>perform(async()=>{const results=await api(nearbyPath(pin,place));setLocal(results);setKind('All');})}/><Button title="All products" secondary disabled={busy} onPress={()=>{setLocal(null);setPin('');setPlace('');}}/></View><Sub>No GPS or address permission. Results match store or declared service PINs; not a distance ranking or delivery guarantee.</Sub></Panel>
 <Field label="Search products" value={search} onChangeText={setSearch} placeholder="What are you looking for?"/><View style={styles.row}>{['All','Physical','Dropshipping','Digital'].map(k=><Choice key={k} title={k==='Physical'?'Local':k==='Dropshipping'?'Supplier-direct':k} active={kind===k} onPress={()=>setKind(k)}/>)}</View>
 <Heading>{local===null?'Explore products':'Retailers matching your area'}</Heading><Sub>{visible.length} products</Sub>
 {visible.length?visible.map(i=><ListingCard key={i.id} item={i} onOpen={setSelected}/>):<Empty>No matching products. Refresh or change the area or filter.</Empty>}
 <Button title="Refresh catalog" secondary disabled={busy} onPress={()=>perform(async()=>{await load();if(local!==null)setLocal(await api(nearbyPath(pin,place)));})}/><Notice>{blocked}</Notice>
 </>:tab==='Wishlist'?<><Heading>Your saved products</Heading>{savedView('ns.wishlist')}{!saved.some(x=>x.kind==='ns.wishlist')?<Empty>No saved products yet.</Empty>:null}</>:tab==='Cart'?<><Heading>Your cart</Heading>{savedView('ns.cart')}{!saved.some(x=>x.kind==='ns.cart')?<Empty>Your cart is empty.</Empty>:null}<Notice>{blocked}</Notice></>:tab==='Orders'?<>
 <Heading>Orders & digital library</Heading>{orders.length?orders.map(o=><Panel key={o.id}><Heading>{o.title}</Heading><Sub>{o.buyer===session.user.id?'Purchase':'Sale'} · {o.status} · {money(o.price)}</Sub>{o.download_file&&o.buyer===session.user.id?<Button title="Open web digital library" secondary onPress={()=>Linking.openURL(web+'#store/orders')}/>:null}</Panel>):<Empty>No recorded orders yet.</Empty>}<Notice>For a free digital file, open the website and sign in to the same account to download securely. This preview does not display physical shipping status.</Notice><Button title="Refresh orders" secondary disabled={busy} onPress={()=>perform(load)}/>
 </>:tab==='Seller'?<>
 <ProfileEditor info={info} busy={busy} onSubmit={factory=>perform(async()=>{await api('/api/store/seller-profile','POST',factory());await load();setMessage('Application submitted for review.');})}/>
 <ListingEditor key={'new-'+allowedKinds(info).join('-')} info={info} files={files} busy={busy} onSave={factory=>submitListing(null,factory)}/>
 <Heading>Your products</Heading>{own.length?own.map(i=><Panel key={i.id}><Heading>{i.title}</Heading><Sub>{marketVisible(i)?'Published':i.active?'Hidden until activation or review':'Unpublished'} · {fulfillmentLabel(i)}</Sub><Sub>{money(i.price)}{i.stock===null?'':' · Stock '+i.stock}</Sub><View style={styles.row}><Button title="Edit" secondary onPress={()=>setEditing(i)}/><Button title={marketVisible(i)?'Unpublish':'Publish / activate'} disabled={busy} onPress={()=>perform(async()=>{await api('/api/store/listings/'+i.id,'PATCH',{active:!marketVisible(i)});await load();})}/></View></Panel>):<Empty>No products yet.</Empty>}<Notice>{blocked}</Notice>
 </>:<Panel><Heading>Your VEYLQON account</Heading><Sub>{session.user.name||session.user.email||'Signed in'}</Sub><Notice>Shop uses your signed-in account and your manually entered local area. It requests no GPS, camera, contacts or background listening permissions.</Notice><Button title="Refresh account data" secondary disabled={busy} onPress={()=>perform(load)}/><Button title="Sign out" onPress={onSignOut}/></Panel>}
 </ScrollView>
 <View style={styles.nav}>{['Discover','Wishlist','Cart','Orders','Seller','Profile'].map(t=><Pressable key={t} accessibilityRole="tab" accessibilityState={{selected:tab===t}} style={[styles.navItem,tab===t&&styles.navActive]} onPress={()=>navigate(t)}><Text style={[styles.navLabel,tab===t&&styles.navLabelActive]}>{t}</Text></Pressable>)}</View>
 <Modal visible={!!selected} transparent animationType="slide" onRequestClose={()=>setSelected(null)}>{selected?<View style={styles.modalBackdrop}><ScrollView style={{maxHeight:"85%"}} contentContainerStyle={styles.modal}><Text style={styles.title}>{selected.title}</Text><Sub>{selected.seller} · {fulfillmentLabel(selected)}</Sub><Text style={styles.price}>{money(selected.price)}</Text><Text style={styles.body}>{selected.description}</Text>{selected.locality?<Sub>Store: {selected.locality} · {selected.postal_code}</Sub>:null}{selected.public_address?<Sub>Public commercial storefront: {selected.public_address}</Sub>:null}{selected.deliveryPins?.length?<Sub>Declared delivery PINs: {selected.deliveryPins.join(', ')}</Sub>:null}<Sub>{selected.kind==='Digital'?'Digital item':selected.stock===null?'Stock not confirmed':'Seller-reported stock: '+selected.stock}</Sub><Notice>{blocked}</Notice>{selected.owner!==session.user.id?<View style={styles.row}><Button title="Wishlist" secondary disabled={busy} onPress={()=>{save(selected,'ns.wishlist');setSelected(null);}}/><Button title="Add to cart" disabled={busy||selected.kind!=='Digital'&&selected.stock===0} onPress={()=>{save(selected,'ns.cart');setSelected(null);}}/></View>:null}<Button title="Close" secondary onPress={()=>setSelected(null)}/></ScrollView></View>:null}</Modal>
 <Modal visible={!!editing} transparent animationType="slide" onRequestClose={()=>setEditing(null)}>{editing?<View style={styles.modalBackdrop}><ScrollView style={{maxHeight:"85%"}} contentContainerStyle={styles.modal}><ListingEditor key={editing.id} item={editing} info={info} files={files} busy={busy} onSave={factory=>submitListing(editing,factory)}/><Button title="Close" secondary onPress={()=>setEditing(null)}/></ScrollView></View>:null}</Modal>
 </SafeAreaView>;
}
function Root(){
 const [session,setSession]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),generation=useRef(0);
 async function update(next){
  if(next)await SecureStore.setItemAsync(CACHE,JSON.stringify(compactSession(next)));
  else await SecureStore.deleteItemAsync(CACHE);
  setSession(next);
 }
 async function boot(){
  const id=++generation.current;setLoading(true);setError('');
  try{let cached;try{cached=JSON.parse(await SecureStore.getItemAsync(CACHE)||'null');}catch{}const next=await restoreSession(cached);if(id===generation.current)await update(next);}
  catch(e){if(id===generation.current)setError('Could not restore the session. '+e.message);}
  finally{if(id===generation.current)setLoading(false);}
 }
 useEffect(()=>{boot();return()=>{generation.current++;};},[]);
 async function logout(){
  generation.current++;const previous=session;setError('');setLoading(true);
  try{const remote=previous?.token||JSON.parse(await SecureStore.getItemAsync(CACHE)||'null')?.token;await update(null);if(remote)try{await request('/api/logout',{token:remote,method:'POST',body:{}});}catch(e){if(e.status!==401)Alert.alert('Signed out on this phone','The network could not confirm remote session revocation. Review linked sessions in your VEYLQON account.');}}
  catch(e){setSession(null);setError('Could not clear stored session. '+e.message);}
  finally{setLoading(false);}
 }
 if(!loading&&!error&&canShop(session))return <BookvynWorkspace key={session.user.id} session={session} onSignOut={logout} onExpired={logout}/>;
 return <AuthScreen session={session} onSession={update} onSignOut={logout} loading={loading} error={error} onRetry={boot}/>;
}
export default function App(){return <SafeAreaProvider><Root/></SafeAreaProvider>;}

const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:C.bg},header:{paddingHorizontal:22,paddingTop:12,paddingBottom:13,flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderColor:C.line},headerTitle:{color:C.ink,fontWeight:'700',fontSize:26,marginTop:4},headerIcon:{width:52,height:52,borderRadius:15},brand:{fontSize:13,fontWeight:'800',letterSpacing:3,color:C.green},content:{padding:18,gap:14,paddingBottom:30},auth:{flexGrow:1,padding:26,justifyContent:'center',gap:18},logo:{width:88,height:88,borderRadius:24},title:{fontSize:29,fontWeight:'700',lineHeight:35,color:C.ink},h2:{fontSize:19,fontWeight:'700',color:C.ink},sub:{fontSize:13,lineHeight:20,color:C.muted},body:{fontSize:15,lineHeight:23,color:C.ink},panel:{backgroundColor:C.card,padding:16,borderRadius:20,borderWidth:1,borderColor:C.line,gap:10},hero:{backgroundColor:C.green,padding:23,borderRadius:24,gap:10},heroTitle:{fontSize:27,lineHeight:32,fontWeight:'700',color:'#fcfaf5'},heroSub:{fontSize:15,lineHeight:22,color:'#f8e8d9'},notice:{backgroundColor:'#f4e8da',color:'#6d453a',padding:12,borderRadius:12,fontSize:13,lineHeight:20},field:{gap:6,marginVertical:3},label:{color:C.ink,fontSize:13,fontWeight:'600'},input:{padding:13,borderRadius:12,backgroundColor:'#fcfaf5',borderWidth:1,borderColor:C.line,color:C.ink,fontSize:15},button:{minHeight:46,paddingHorizontal:15,paddingVertical:13,justifyContent:'center',alignItems:'center',borderRadius:12,backgroundColor:C.green,flexShrink:1},buttonLabel:{color:'#fff',fontWeight:'700',fontSize:13,textAlign:'center'},secondary:{backgroundColor:C.soft,borderWidth:1,borderColor:C.line},secondaryLabel:{color:C.ink},disabled:{opacity:.48},chip:{borderWidth:1,borderColor:C.line,paddingVertical:9,paddingHorizontal:12,borderRadius:18,backgroundColor:'#fff'},chipActive:{backgroundColor:C.green,borderColor:C.green},chipText:{fontSize:12,color:C.ink,fontWeight:'600'},chipTextActive:{color:'#fff'},row:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},check:{flexDirection:'row',gap:10,alignItems:'center',paddingVertical:6},checkIcon:{fontSize:24,color:C.green},empty:{padding:20,alignItems:'center'},product:{flexDirection:'row',gap:13,padding:12,backgroundColor:'#fff',borderWidth:1,borderColor:C.line,borderRadius:18},cover:{width:76,height:99,borderRadius:13,backgroundColor:C.soft,alignItems:'center',justifyContent:'center'},coverMark:{fontSize:34,color:C.green},productText:{flex:1,gap:3},productName:{fontWeight:'700',fontSize:17,color:C.ink},price:{color:C.green,fontWeight:'800',fontSize:18},nav:{flexDirection:'row',paddingHorizontal:5,paddingTop:8,paddingBottom:8,borderTopWidth:1,borderColor:C.line,backgroundColor:'#fcfaf5'},navItem:{flex:1,paddingVertical:12,paddingHorizontal:2,borderRadius:12,alignItems:'center',justifyContent:'center'},navActive:{backgroundColor:C.soft},navLabel:{fontSize:10,color:C.muted,fontWeight:'600'},navLabelActive:{color:C.green,fontWeight:'800'},modalBackdrop:{flex:1,backgroundColor:'#0006',justifyContent:'flex-end'},modal:{marginTop:85,backgroundColor:C.bg,padding:24,borderTopLeftRadius:26,borderTopRightRadius:26,gap:14,paddingBottom:36}
});
