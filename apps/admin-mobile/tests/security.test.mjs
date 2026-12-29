import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {ADMIN_ENTRY,ADMIN_ORIGIN,isAdminNavigationAllowed} from '../src/security.mjs';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');

test('Only actual approved admin screen URLs are navigable',()=>{
 assert.equal(ADMIN_ENTRY,'https://veylqon.pages.dev/fitvyn-admin/201/index.html');
 assert.equal(isAdminNavigationAllowed(ADMIN_ENTRY),true);
 assert.equal(isAdminNavigationAllowed(ADMIN_ORIGIN+'/fitvyn-admin/'),true);
 for(let i=201;i<=218;i++)assert.equal(isAdminNavigationAllowed(ADMIN_ORIGIN+'/fitvyn-admin/'+i+'/index.html'),true);
 for(const path of ['/fitvyn-admin/200/index.html','/fitvyn-admin/219/index.html','/fitvyn/201/index.html','/admin.html','/fitvyn-admin/201/index.html?token=secret','/fitvyn-admin/201/index.html#otp','/fitvyn-admin/%2e%2e/fitvyn-admin/201/index.html','/fitvyn-admin/201/index.html/','/fitvyn-admin/../fitvyn-admin/201/index.html','/fitvyn-admin/201/../201/index.html'])
   assert.equal(isAdminNavigationAllowed(ADMIN_ORIGIN+path),false,path);
});
test('Reject host lookalikes, credentials and unsafe URI schemes',()=>{
 for(const url of [null,undefined,'','http://veylqon.pages.dev/fitvyn-admin/201/index.html','https://veylqon.pages.dev.evil.test/fitvyn-admin/201/index.html','https://evil.test@veylqon.pages.dev/fitvyn-admin/201/index.html','https://veylqon.pages.dev@evil.test/fitvyn-admin/201/index.html','https://veylqon.pages.dev:8443/fitvyn-admin/201/index.html','https://veylqon.pages.dev\\fitvyn-admin\\201/index.html','https://veylqon.pages.dev/fitvyn-admin/201/index.html\n','javascript:alert(1)','file:///android_asset/index.html','content://admin','intent://veylqon.pages.dev/fitvyn-admin/201/index.html','data:text/html,hello','about:blank','blob:https://veylqon.pages.dev/fitvyn-admin/201/index.html'])
  assert.equal(isAdminNavigationAllowed(url),false,String(url));
});
test('Admin WebView never exposes a message bridge, filesystem or persisted HTTP cache',()=>{
 const source=read('../App.js');
 for(const required of ['mixedContentMode="never"','allowFileAccess={false}','allowUniversalAccessFromFileURLs={false}','allowFileAccessFromFileURLs={false}','geolocationEnabled={false}','cacheEnabled={false}','cacheMode="LOAD_NO_CACHE"','incognito={true}','sharedCookiesEnabled={false}','thirdPartyCookiesEnabled={false}','setSupportMultipleWindows={false}','javaScriptCanOpenWindowsAutomatically={false}','saveFormDataDisabled={true}','webviewDebuggingEnabled={false}','onShouldStartLoadWithRequest={request=>isAdminNavigationAllowed(request.url)}'])assert.ok(source.includes(required),required);
 for(const forbidden of ['onMessage=','injectedJavaScript','injectJavaScript(','Linking.openURL','AsyncStorage','SecureStore'])assert.ok(!source.includes(forbidden),forbidden);
 const config=JSON.parse(read('../app.json')).expo;assert.equal(config.name,'VEYLQON Admin');assert.equal(config.android.package,'com.veylqon.admin');assert.equal(config.android.allowBackup,false);assert.deepEqual(config.android.permissions,['android.permission.INTERNET']);
});
