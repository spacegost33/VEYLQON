import test from 'node:test';
import assert from 'node:assert/strict';
import {forward} from '../cloudflare/proxy.js';
import {pagesClientIP,pagesOrigin} from '../server/core/pages-bridge.js';
const secret = 'a'.repeat(64);
function request(path='/api/session', opts={}) {
  return new Request(pagesOrigin+path,{...opts,headers:{'CF-Connecting-IP':'192.0.2.1',...opts.headers}});
}
test('Pages API routes forward session cookies and keep responses private',async()=>{
  const result=await forward({request:request('/api/session?q=1',{headers:{Cookie:'nova_session=fixture','X-Nova-Client-IP':'5.5.5.5'}}),env:{NOVA_PROXY_SECRET:secret}},
    async(url,opts)=>{
      assert.equal(url.href,'https://nova-x-ecosystem.onrender.com/api/session?q=1');
      assert.equal(opts.headers.get('cookie'),'nova_session=fixture');
      assert.equal(opts.headers.get('x-nova-client-ip'),'192.0.2.1');
      assert.equal(opts.headers.get('x-nova-proxy-secret'),secret);
      assert.equal(opts.redirect,'manual');
      return new Response('{}',{headers:{'Set-Cookie':'nova_session=fixture; Secure; HttpOnly; Path=/; SameSite=Lax'}});
    });
  assert.equal(result.status,200);
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.match(result.headers.get('set-cookie'),/HttpOnly/);
});
test('Cross-site writes, preview domains and unconfigured bridges are blocked',async()=>{
  const call=()=>assert.fail('Unexpected upstream request');
  for(const req of [request('/api/login',{method:'POST',body:'{}',headers:{Origin:'https://evil.example'}}),
    request('/api/login',{method:'POST',body:'{}'}),
    new Request('https://preview.nova-x-ecosystem.pages.dev/api/session')])
    assert.equal((await forward({request:req,env:{NOVA_PROXY_SECRET:secret}},call)).status,403);
  assert.equal((await forward({request:request(),env:{}},call)).status,503);
  assert.equal((await forward({request:request('/index.html'),env:{NOVA_PROXY_SECRET:secret}},call)).status,404);
});
test('The origin trusts a verified bridge IP only',()=>{
  assert.equal(pagesClientIP({headers:{}},secret),null);
  assert.equal(pagesClientIP({headers:{'x-nova-proxy-secret':secret,'x-nova-client-ip':'192.0.2.1'}},secret),'192.0.2.1');
  for(const headers of [{'x-nova-client-ip':'192.0.2.1'},{'x-nova-proxy-secret':'b'.repeat(64),'x-nova-client-ip':'192.0.2.1'},{'x-nova-proxy-secret':secret,'x-nova-client-ip':'fake'}])
    assert.throws(()=>pagesClientIP({headers},secret),{status:403});
});
test('Render HTTP origin policy accepts authenticated Pages writes and preserves legacy access',async()=>{
  const {start}=await import('../server/index.js');
  const oldOrigin='https://nova-x-ecosystem.onrender.com';
  process.env.APP_ORIGIN=oldOrigin;
  process.env.NOVA_PROXY_SECRET=secret;
  const app=await start(0);
  try {
    const base='http://127.0.0.1:'+app.port;
    const headers={'X-Nova-Proxy-Secret':secret,'X-Nova-Client-IP':'192.0.2.1'};
    const logout=(origin,extra={})=>fetch(base+'/api/logout',{method:'POST',headers:{Origin:origin,...extra}});
    assert.equal((await logout(oldOrigin)).status,200);
    assert.equal((await logout(pagesOrigin,headers)).status,200);
    assert.equal((await logout(pagesOrigin)).status,403);
    assert.equal((await logout(pagesOrigin,{...headers,'X-Nova-Proxy-Secret':'b'.repeat(64)})).status,403);
    assert.equal((await logout('https://evil.example',headers)).status,403);
    assert.equal((await fetch(base+'/health',{headers})).status,200);
    assert.equal((await fetch(base+'/health',{headers:{'X-Nova-Client-IP':'192.0.2.1'}})).status,403);
  } finally {
    await app.close();
    delete process.env.APP_ORIGIN;
    delete process.env.NOVA_PROXY_SECRET;
  }
});

test('Explicit custom HTTPS site and API bind only the selected project and upstream',async()=>{
  const site='https://app.veylqon.example',api='https://api.veylqon.example';
  const env={NOVA_PAGES_ORIGIN:site,NOVA_API_ORIGIN:api,NOVA_PROXY_SECRET:secret};
  const req=new Request(site+'/api/session?q=1',{headers:{'CF-Connecting-IP':'192.0.2.1','X-Nova-Proxy-Secret':'spoof',Host:'attacker.example','X-Forwarded-Host':'attacker.example'}});
  const result=await forward({request:req,env},async(url,opts)=>{
    assert.equal(url.href,api+'/api/session?q=1');
    assert.equal(opts.headers.get('X-Nova-Proxy-Secret'),secret);
    assert.equal(opts.headers.get('Host'),null);
    assert.equal(opts.headers.get('X-Forwarded-Host'),null);
    return new Response('{}');
  });
  assert.equal(result.status,200);
  const noCall=()=>assert.fail('unexpected upstream');
  assert.equal((await forward({request:request(),env},noCall)).status,403);
  assert.equal((await forward({request:new Request(site+'/api/logout',{method:'POST',headers:{Origin:pagesOrigin,'CF-Connecting-IP':'192.0.2.1'}}),env},noCall)).status,403);
  for(const value of ['','http://api.example','https://user@api.example','https://api.example/path','https://api.example/','https://api.example#x','https://api.example?x','https://127.0.0.1','https://[::1]','https://2130706433','https://local','https://api.local','https://api.example:444','https://*.example',site]){
    assert.equal((await forward({request:req,env:{...env,NOVA_API_ORIGIN:value}},noCall)).status,503,value);
  }
  assert.equal((await forward({request:req,env:{...env,NOVA_PAGES_ORIGIN:'*'}},noCall)).status,503);
});

test('Configured Pages origin requires verified bridge credentials for Render, without replacing direct Render origin',async()=>{
  const {start}=await import('../server/index.js');
  const site='https://app.veylqon.example',direct='https://nova-x-ecosystem.onrender.com';
  process.env.APP_ORIGIN=direct;process.env.NOVA_PAGES_ORIGIN=site;process.env.NOVA_PROXY_SECRET=secret;
  const app=await start(0);
  try{
    const base='http://127.0.0.1:'+app.port;
    const headers={'X-Nova-Proxy-Secret':secret,'X-Nova-Client-IP':'192.0.2.1'};
    const logout=(origin,extra={})=>fetch(base+'/api/logout',{method:'POST',headers:{Origin:origin,...extra}});
    assert.equal((await logout(site,headers)).status,200);
    assert.equal((await logout(site)).status,403);
    assert.equal((await logout(site,{...headers,'X-Nova-Proxy-Secret':'b'.repeat(64)})).status,403);
    assert.equal((await logout(pagesOrigin,headers)).status,403);
    assert.equal((await logout(direct)).status,200);
  }finally{await app.close();delete process.env.APP_ORIGIN;delete process.env.NOVA_PAGES_ORIGIN;delete process.env.NOVA_PROXY_SECRET;}
});
