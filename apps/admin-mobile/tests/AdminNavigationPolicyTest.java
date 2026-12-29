package com.reactnativecommunity.webview;
public final class AdminNavigationPolicyTest {
 public static void main(String[] args){
   String origin="https://veylqon.pages.dev";
   for(int i=201;i<=218;i++)if(!AdminNavigationPolicy.allowed(origin+"/fitvyn-admin/"+i+"/index.html"))throw new AssertionError("denied "+i);
   if(!AdminNavigationPolicy.allowed(origin+"/fitvyn-admin/"))throw new AssertionError("root denied");
   String[] bad={null,"","javascript:alert(1)","file:///android_asset/index.html","content://provider/x","about:blank","http://veylqon.pages.dev/fitvyn-admin/201/index.html","https://veylqon.pages.dev.evil.test/fitvyn-admin/201/index.html","https://evil@veylqon.pages.dev/fitvyn-admin/201/index.html","https://veylqon.pages.dev:8443/fitvyn-admin/201/index.html",origin+"/fitvyn/201/index.html",origin+"/fitvyn-admin/220/index.html",origin+"/fitvyn-admin/201/index.html?token=x",origin+"/fitvyn-admin/201/index.html#x",origin+"/fitvyn-admin/201/index.html\n",origin+"/fitvyn-admin/%2e%2e/201/index.html",origin+"/fitvyn-admin/201/../201/index.html"};
   for(String x:bad)if(AdminNavigationPolicy.allowed(x))throw new AssertionError("allowed "+x);
   System.out.println("Native admin URL policy: approved 19 URLs, denied "+bad.length+" hostile/invalid URLs");
 }
}
