// Android WebView's JS callback can time out fail-open. Harden this exact
// pinned app-local dependency, never a shared/hoisted installation.
const fs=require('node:fs'),path=require('node:path');
const marker='VEYLQON_ADMIN_NATIVE_GUARD_V1';
function once(text,needle,value){
 if(text.split(needle).length!==2)throw Error('Unexpected pinned WebView source: '+needle);
 return text.replace(needle,value);
}
function harden(root=path.resolve(__dirname,'..')){
 const pkg=path.join(root,'node_modules','react-native-webview');
 if(!fs.existsSync(pkg)||fs.realpathSync(pkg)!==pkg)throw Error('Admin requires its own local WebView installation');
 if(JSON.parse(fs.readFileSync(path.join(pkg,'package.json'),'utf8')).version!=='13.16.0')throw Error('Re-review WebView hardening for version change');
 const src=path.join(pkg,'android','src','main','java','com','reactnativecommunity','webview');
 const client=path.join(src,'RNCWebViewClient.java'),chrome=path.join(src,'RNCWebChromeClient.java'),manager=path.join(src,'RNCWebViewManagerImpl.kt'),moduleImpl=path.join(src,'RNCWebViewModuleImpl.java');
 let c=fs.readFileSync(client,'utf8'),h=fs.readFileSync(chrome,'utf8'),m=fs.readFileSync(manager,'utf8'),u=fs.readFileSync(moduleImpl,'utf8');
 if(!c.includes(marker)){
  c=once(c,'    public boolean shouldOverrideUrlLoading(WebView view, String url) {','    public boolean shouldOverrideUrlLoading(WebView view, String url) {\n        // '+marker+'\n        if (!AdminNavigationPolicy.allowed(url)) return true;');
  c=once(c,'    public void onPageStarted(WebView webView, String url, Bitmap favicon) {','    public void onPageStarted(WebView webView, String url, Bitmap favicon) {\n      if (!AdminNavigationPolicy.allowed(url)) { webView.stopLoading(); return; }');
  c=once(c,'    @Override\n    public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {',
    '    @Override\n    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {\n        if (request.isForMainFrame() && !AdminNavigationPolicy.allowed(request.getUrl().toString())) {\n            return new WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", java.util.Collections.singletonMap("Cache-Control", "no-store"), new java.io.ByteArrayInputStream(new byte[0]));\n        }\n        return super.shouldInterceptRequest(view, request);\n    }\n\n    @Override\n    public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {');
 }
 if(!h.includes(marker)){
  h=once(h,'    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {','    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {\n        // '+marker+'\n        if (AdminNavigationPolicy.isRestricted()) return false;');
  h=once(h,'    public void onPermissionRequest(final PermissionRequest request) {','    public void onPermissionRequest(final PermissionRequest request) {\n        if (AdminNavigationPolicy.isRestricted() && (this.permissionRequest != null || !AdminNavigationPolicy.mediaAllowed(this.mWebView.getUrl(), request.getOrigin().toString(), request.getResources()))) { request.deny(); return; }');
  h=once(h,'            permissionRequest.grant(grantedPermissions.toArray(new String[0]));', '            if (AdminNavigationPolicy.isRestricted() && !AdminNavigationPolicy.mediaAllowed(this.mWebView.getUrl(), permissionRequest.getOrigin().toString(), permissionRequest.getResources())) permissionRequest.deny(); else permissionRequest.grant(grantedPermissions.toArray(new String[0]));');
  h=once(h,'    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {','    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {\n        if (AdminNavigationPolicy.isRestricted()) { callback.invoke(origin, false, false); return; }');
  h=once(h,'    public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {','    public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {\n        if (AdminNavigationPolicy.isRestricted() && (!AdminNavigationPolicy.evidenceChooser(webView.getUrl()) || fileChooserParams.isCaptureEnabled())) { filePathCallback.onReceiveValue(null); return true; }');
 }
 if(!u.includes(marker)){
  u=once(u,'        if (!needsCameraPermission()) {', '        if (!needsCameraPermission() && !AdminNavigationPolicy.isRestricted()) { // '+marker);
 }
 if(!m.includes(marker)){
  m=once(m,'        webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->','        webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->\n            // '+marker+'\n            if (AdminNavigationPolicy.isRestricted()) return@DownloadListener');
  m=once(m,'            loadSource(viewWrapper, source)\n        }\n        mPendingSource = null',
    '            if (AdminNavigationPolicy.isRestricted()) {\n                val url = if (source.hasKey("uri")) source.getString("uri") else null\n                if (AdminNavigationPolicy.allowed(url)) {\n                    CookieManager.getInstance().removeAllCookies { _ ->\n                        CookieManager.getInstance().flush()\n                        android.webkit.WebStorage.getInstance().deleteAllData()\n                        loadSource(viewWrapper, source)\n                    }\n                }\n            } else {\n                loadSource(viewWrapper, source)\n            }\n        }\n        mPendingSource = null');
 }
 if(!c.includes('if (!AdminNavigationPolicy.allowed(url)) return true;')||!c.includes('request.isForMainFrame() && !AdminNavigationPolicy.allowed')||!h.includes('AdminNavigationPolicy.evidenceChooser(webView.getUrl())')||!h.includes('filePathCallback.onReceiveValue(null); return true;')||!h.includes('AdminNavigationPolicy.mediaAllowed(this.mWebView.getUrl()')||!h.includes('permissionRequest.deny(); else permissionRequest.grant')||!m.includes('CookieManager.getInstance().removeAllCookies { _ ->')||!m.includes('return@DownloadListener'))throw Error('Incomplete admin native guards');
 fs.writeFileSync(client,c);fs.writeFileSync(chrome,h);fs.writeFileSync(manager,m);fs.writeFileSync(moduleImpl,u);
 fs.copyFileSync(path.join(__dirname,'..','native','AdminNavigationPolicy.java'),path.join(src,'AdminNavigationPolicy.java'));
}
module.exports=harden;
if(require.main===module){harden();console.log('Pinned local Android WebView secured');}
