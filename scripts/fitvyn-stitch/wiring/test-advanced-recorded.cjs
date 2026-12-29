'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{JSDOM}=require(process.env.FITVYN_JSDOM||'jsdom');
const source=process.env.FITVYN_STITCH_SOURCE||process.env.FV_SOURCE||path.resolve(__dirname,'../../../../fitvyn-stitch-source/stitch_fitness_app_android_dashboard');
const wiring=fs.readFileSync(path.join(__dirname,'advanced.js'),'utf8');
(async()=>{

 const results=[];
 const data={user:{id:'u1',name:'Actual User',email:'actual@example.test',username:'actual'},profile:{id:'u1',name:'Actual User',username:'actual',bio:'Real bio',city:'',visibility:'Only Me',show_level:true,followers:0,follows:0,activities:[],clubs:[]},settings:{units:'metric',activity_visibility:'Only Me',gps_visibility:'Only Me',discoverable:false,reduceMotion:true},revision:1,items:[],plan:{pricePaise:1000,periodDays:30,enabled:true},active:false,paymentsEnabled:false,discountPaise:0,totalPaise:1000,pricePaise:1000,periodDays:30,totals:{distance:0,minutes:0,activities:0},days:[],activity:{id:'a1',revision:1,title:'Actual Run',type:'Run',date:'2026-12-28',distance:3,minutes:20,source:'GPS',gps:{gain:0,seconds:1200},points:[],splits:[]},event:{id:'x1',title:'Actual Challenge',goal:20,starts:'2026-12-20',ends:'2027-01-03',details:'Details',sport:'Run'},scores:[],joined:false,km:0,name:'Actual Club',description:'Actual description',member_count:0,visibility:'Public'};
 for(let n=56;n<=118;n++){
  const dir=fs.readdirSync(source).find(x=>x.startsWith(String(n)+'.'));
  let html=fs.readFileSync(path.join(source,dir,'code.html'),'utf8')
    .replace(/data:image[^"']+/g,'').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,'').replace(/\son\w+="[^"]*"/gi,'').replace(/\son\w+='[^']*'/gi,'');
  const errors=[];const dom=new JSDOM(html,{url:'https://fitvyn.local/',runScripts:'outside-only'});const {window}=dom; window.addEventListener('error',e=>errors.push(e.message));
  {
   window.results={paths:[],toasts:[],go:[],ready:false};window.confirm=()=>false;
   const state={};
   window.FV={screen:n,params:{id:'a1',postId:'p1',clubId:'c1',challengeId:'x1',peerId:'u1'},api:async(p,m,b)=>{window.results.paths.push([p,m,b]);if(p.includes('/training?'))return {plan:null,changes:[],completed:[]};if(p.includes('/membership/catalogue'))return {items:[]};return data},native:async(action)=>action==='auth.session'?{user:data.user}:{pendingCount:0,draft:null},go:(...x)=>window.results.go.push(x),back:()=>{},toast:m=>window.results.toasts.push(m),state:(k,v)=>v===undefined?state[k]:(state[k]=v),setTheme(){},ready(){window.results.ready=true}};
  }
  window.eval(wiring);for(let i=0;i<100&&!window.results.ready;i++)await new Promise(r=>setTimeout(r,10));
  const document=window.document;const walker=document.createTreeWalker(document.querySelector('main')||document.body,window.NodeFilter.SHOW_TEXT);let out=[];while(walker.nextNode()){const n=walker.currentNode,e=n.parentElement,v=n.nodeValue.trim();if(v&&!e.closest('script,style,svg,[hidden],.hidden,[style*="display: none"],nav,.material-symbols-outlined,.material-symbols-rounded'))out.push(v.replace(/\s+/g,' '));}console.log(n,JSON.stringify(out));const result={result:window.results,buttonCount:document.querySelectorAll('button,a').length,handled:Array.from(document.querySelectorAll('button,a')).filter(e=>e.__fvHandled).length};
  if(errors.length||result.result.toasts.length||result.buttonCount!==result.handled)console.log(n,JSON.stringify({errors,...result}));
  results.push({n,errors,...result});window.close();
 }
 assert.equal(results.length,63);assert.equal(results.filter(x=>x.errors.length).length,0);assert.equal(results.filter(x=>x.result.ready===false).length,0);
 console.log('63 genuine Stitch screens loaded and initialized.');
})().catch(e=>{console.error(e);process.exit(1)});
