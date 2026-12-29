package com.reactnativecommunity.webview;
import java.util.regex.Pattern;
/** App-specific fail-closed main-frame policy. No bridge or injected JS. */
public final class AdminNavigationPolicy {
    private AdminNavigationPolicy() {}
    private static final Pattern URL = Pattern.compile(
        "\\Ahttps://veylqon\\.pages\\.dev/fitvyn-admin/(?:(?:20[1-9]|21[0-8])/index\\.html)?\\z");
    public static boolean isRestricted() { return true; }
    public static boolean allowed(String value) {
        return value != null && value.length() <= 300 && URL.matcher(value).matches();
    }
}
