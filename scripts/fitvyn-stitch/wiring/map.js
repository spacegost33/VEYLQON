/* Fitvyn map controller. All route/GPS geometry stays in this document.
 * Only provider tile/style/glyph/sprite requests are allowed; no account data. */
(function(g){
'use strict';
const provider='https://tiles.openfreemap.org', consentKey='fitvynStreetMapEnabled';
const geographicDefault=[78.9629,20.5937]; // country overview, never a device fix
const point=p=>{const lat=p?.lat??p?.latitude,lon=p?.lon??p?.longitude;return typeof lat==='number'&&typeof lon==='number'&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=85.051129&&Math.abs(lon)<=180?{lat,lon,segment:!!p.segment}:null};
const points=v=>{const result=[];let gap=false;for(const raw of Array.isArray(v)?v.slice(0,12000):[]){const p=point(raw);if(!p){gap=true;continue}if(gap&&result.length)p.segment=true;result.push(p);gap=false}return result};
const lngLat=p=>[p.lon,p.lat];
const feature=(geometry,properties={})=>({type:'Feature',geometry,properties});
function routeData(input,{markers=true,current=false,waypoints=false}={}){
 const ps=points(input),lines=[];let line=[];
 for(const p of ps){if(p.segment&&line.length){if(line.length>1)lines.push(line);line=[]}line.push(lngLat(p))}if(line.length>1)lines.push(line);
 const features=lines.length?[feature({type:'MultiLineString',coordinates:lines},{kind:'route'})]:[];
 if(ps.length&&markers){const add=(p,kind)=>features.push(feature({type:'Point',coordinates:lngLat(p)},{kind}));
  if(waypoints)ps.slice(0,20).forEach(p=>add(p,'waypoint'));else{add(ps[0],'start');if(ps.length>1)add(ps.at(-1),current?'current':'finish')}}
 return {type:'FeatureCollection',features};
}
function viewport(ps){
 const p=points(ps);if(!p.length)return {center:geographicDefault,zoom:4};
 const lons=p.map(x=>x.lon), lats=p.map(x=>x.lat), minLon=Math.min(...lons),maxLon=Math.max(...lons),minLat=Math.min(...lats),maxLat=Math.max(...lats);
 if(p.length===1||maxLon-minLon<1e-7&&maxLat-minLat<1e-7)return {center:lngLat(p[0]),zoom:15};
 // The 180° meridian is wrapped so a short international route remains short.
 if(maxLon-minLon>180){const shifted=lons.map(n=>n<0?n+360:n);return {bounds:[[Math.min(...shifted),minLat],[Math.max(...shifted),maxLat]]}}
 return {bounds:[[minLon,minLat],[maxLon,maxLat]]};
}
function allowedRequest(url){try{const u=new URL(url);if(u.origin!==provider||u.username||u.password||u.search||u.hash)throw Error();return {url:u.href,credentials:'omit'}}catch{throw Error('Map resource origin not permitted.')}}
const granted=v=>v===true||v==='granted'||v?.granted===true||v?.status==='granted';
let controllers=new Set(),consent=false;
const canLoad=()=>{try{return consent||g.FV?.state?.(consentKey)===true}catch{return consent}};
function grant(){consent=true;try{g.FV?.state?.(consentKey,true)}catch{};for(const c of controllers)c.refresh()}
function revoke(){consent=false;try{g.FV?.state?.(consentKey,false)}catch{};for(const c of controllers)c.refresh()}
function mount(svg,options={}){
 if(!svg?.parentElement)return null;
 if(svg.__fvMap){svg.__fvMap.update(options);return svg.__fvMap}
 const host=svg.parentElement, doc=svg.ownerDocument;
 if(g.getComputedStyle?.(host)?.position==='static')host.style.position='relative';
 const surface=doc.createElement('div');surface.className='fv-geographic-map';surface.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;visibility:hidden;';svg.after(surface);
 const canvas=doc.createElement('div');canvas.style.cssText='position:absolute;inset:0;';surface.append(canvas);
 const panel=doc.createElement('div');panel.className='fv-map-status';panel.setAttribute('role','status');panel.style.cssText='position:absolute;left:8px;bottom:8px;right:8px;z-index:5;background:var(--fv-map-panel,#ffffffed);color:var(--fv-map-ink,#23362d);border-radius:8px;padding:6px 9px;font:11px/1.4 system-ui,sans-serif;box-shadow:0 1px 5px #0002;';svg.after(panel);const screen=Number(g.FV?.screen);if([26,35,37,40,58].includes(screen)){panel.style.bottom='auto';panel.style.top=[35,58].includes(screen)?'80px':'8px';panel.style.right=[26,35,58].includes(screen)?'70px':'8px'}
 const info=doc.createElement('span');panel.append(info);
 const action=doc.createElement('button');action.type='button';action.style.cssText='border:0;background:transparent;color:inherit;text-decoration:underline;font:inherit;font-weight:700;padding:4px;';action.dataset.fvBound='true';panel.append(action);
 const attribution=doc.createElement('small');attribution.style.cssText='display:block;font:10px/1.25 system-ui,sans-serif';panel.append(attribution);for(const [i,[key,label]] of [['omt','© OpenMapTiles'],['osm','© OpenStreetMap contributors'],['ofm','OpenFreeMap']].entries()){if(i)attribution.append(doc.createTextNode(' · '));const link=doc.createElement('button');link.type='button';link.dataset.fvBound='true';link.textContent=label;link.style.cssText='font:inherit;color:inherit;border:0;background:none;text-decoration:underline;padding:0;';link.onclick=()=>g.FV?.native?.('map.attribution',{source:key}).catch(()=>{});attribution.append(link)}
 let map=null, config={}, lastData='',ready=false,failed=false,timer=null,style=null,initialized=false,networkError=false;
 const sourceId='fitvyn-route', ink=()=>doc.documentElement.classList.contains('dark')?'#cee9bd':'#335f42';
 const theme=()=>doc.documentElement.classList.contains('dark')?'dark':'liberty';
 function message(text,label='',fn=null){info.textContent=text;action.hidden=!label;action.textContent=label;action.onclick=fn;}
 function dispose(){clearTimeout(timer);if(map){try{map.remove()}catch{}map=null}ready=false;initialized=false;networkError=false;lastData='';surface.style.visibility='hidden';surface.style.pointerEvents='none';svg.style.visibility='visible';}
 function fail(){failed=true;dispose();message('Street map unavailable. Saved GPS route remains visible.', 'Retry',()=>{failed=false;refresh()})}
 function camera(fit=true){if(!map)return;const ps=points(config.points),planned=points(config.planned),all=ps.length?ps:planned,center=point(config.center);let v=viewport(fit&&all.length?all:center?[center]:all);
  try{if(v.bounds)map.fitBounds(v.bounds,{padding:28,maxZoom:17,duration:0});else map.jumpTo({...v,bearing:0,pitch:0});}catch{}}
 function render(){if(!map||!ready)return;const color=ink(),data=routeData(config.points,config),fix=point(config.fix);const planned=routeData(config.planned,{markers:false});for(const f of planned.features){f.properties.kind='planned';data.features.unshift(f)};
  if(fix)data.features.push(feature({type:'Point',coordinates:lngLat(fix)},{kind:'current'}));
  const source=map.getSource(sourceId);const key=JSON.stringify(data);if(!source){map.addSource(sourceId,{type:'geojson',data});
   map.addLayer({id:'fv-planned',type:'line',source:sourceId,filter:['==',['get','kind'],'planned'],layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#7d91ae','line-width':4,'line-dasharray':[2,2]}});
   map.addLayer({id:'fv-route-halo',type:'line',source:sourceId,filter:['==',['get','kind'],'route'],layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#fff','line-width':7,'line-opacity':0.8}});
   map.addLayer({id:'fv-route',type:'line',source:sourceId,filter:['==',['get','kind'],'route'],layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':color,'line-width':4}});
   map.addLayer({id:'fv-pins',type:'circle',source:sourceId,filter:['==',['geometry-type'],'Point'],paint:{'circle-color':['case',['==',['get','kind'],'current'],'#2379ea',color],'circle-radius':['case',['==',['get','kind'],'current'],7,5],'circle-stroke-color':'#fff','circle-stroke-width':2}});
  }else if(lastData!==key)source.setData(data);lastData=key;
 }
 function refresh(){
  const sensitive=points(config.points).length||points(config.planned).length||point(config.center)||point(config.fix);const authorized=!sensitive||canLoad();
  if(!authorized){dispose();message('Street maps share viewed map tiles with OpenFreeMap. Your GPS trace stays on-device here.', 'Enable street maps',grant);return}
  if(failed)return;
  const wanted=theme();
  if(map){if(wanted!==style){style=wanted;ready=false;networkError=false;lastData='';map.setStyle(provider+'/styles/'+style);message('Loading street map…');return}render();return}
  if(!g.maplibregl?.Map){fail();return}
  try{
   style=wanted;const start=viewport(points(config.points).length?config.points:points(config.planned).length?config.planned:point(config.center)?[config.center]:[]);
   map=new g.maplibregl.Map({container:canvas,style:provider+'/styles/'+style,center:start.center||geographicDefault,zoom:start.zoom??4,maxZoom:19,minZoom:2,attributionControl:false,dragRotate:false,pitchWithRotate:false,trackResize:true,interactive:config.interactive!==false,transformRequest:allowedRequest,fadeDuration:100,refreshExpiredTiles:true,renderWorldCopies:false});
   surface.style.visibility='hidden';surface.style.pointerEvents='none';
   message('Loading street map…');
   timer=setTimeout(()=>{if(surface.style.visibility!=='visible')fail()},18000);
   map.on('error',()=>{networkError=true;if(!initialized&&!map?.isStyleLoaded?.())return;message('Some map data is unavailable. Route data remains preserved.', 'Retry',()=>{dispose();failed=false;refresh()})});
   map.on('style.load',()=>{if(!map)return;try{ready=true;render();if(!initialized){initialized=true;camera();}if(typeof map.resize==='function')map.resize();}catch{fail()}});
   map.on('idle',()=>{if(!map||!ready)return;clearTimeout(timer);if(networkError&&!map.areTilesLoaded?.()){fail();return}surface.style.visibility='visible';surface.style.pointerEvents=config.interactive===false?'none':'auto';svg.style.visibility='hidden';message(networkError?'Some street data unavailable':'Street map', networkError?'Retry':canLoad()?'Privacy':'',networkError?()=>{dispose();failed=false;refresh()}:canLoad()?()=>{if(g.confirm?.('Turn off street maps for private GPS locations?'))revoke()}:null)});
   map.on('click',e=>{const p=point({lat:e.lngLat?.lat,lon:e.lngLat?.lng});if(p&&config.onPick)config.onPick(p)});
   map.on('webglcontextlost',fail);
  }catch{fail()}
 }
 const controller={update(o={}){const oldLength=points(config.points).length,oldCenter=point(config.center),oldFollow=config.follow;config={...config,...o};refresh();if(map&&ready){const p=point(config.center);if(o.recenter||p&&(p.lat!==oldCenter?.lat||p.lon!==oldCenter?.lon))camera(false);else if(config.fitOnUpdate&&points(config.points).length!==oldLength)camera();else if(config.follow&&points(config.points).length&&(points(config.points).length!==oldLength||!oldFollow)){const last=points(config.points).at(-1);map.easeTo({center:lngLat(last),duration:200});}}},refresh,centerOn(p){const f=point(p);if(!f)return;this.update({center:f,fix:f,recenter:true})},zoomBy(d){if(map&&ready)map.easeTo({zoom:Math.max(2,Math.min(19,map.getZoom()+d)),duration:200});else g.FV?.toast?.('Enable or retry street maps first.')},north(){if(map&&ready)map.easeTo({bearing:0,pitch:0,duration:200});else g.FV?.toast?.('Enable or retry street maps first.')},fit(){if(map&&ready)camera();else g.FV?.toast?.('Enable or retry street maps first.')},destroy(){dispose();panel.remove();surface.remove();controllers.delete(controller);delete svg.__fvMap},center(){const c=map&&ready?map.getCenter():null;return c?point({lat:c.lat,lon:c.lng}):point(config.center)}};
 svg.__fvMap=controller;controllers.add(controller);controller.update(options);return controller;
}
if(g.addEventListener)g.addEventListener('pagehide',()=>{for(const c of [...controllers])c.destroy()},{once:true});
g.FitvynMap={mount,point,points,routeData,viewport,allowedRequest,granted};
})(globalThis);
