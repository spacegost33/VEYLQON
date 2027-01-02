package com.reactnativecommunity.webview;
import java.util.regex.Pattern;
/** App-specific fail-closed main-frame policy. No bridge or injected JS. */
public final class AdminNavigationPolicy {
    private AdminNavigationPolicy() {}
    private static final Pattern SKILQON = Pattern.compile("\\Ahttps://mentorslate\\.veylqon\\.pages\\.dev/mentorslate/s/A(?:00[1-9]|0[1-3][0-9]|04[0-8])\\.html(?:\\?id=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?\\z");
    private static final Pattern URL = Pattern.compile(
        "\\Ahttps://veylqon\\.pages\\.dev/fitvyn-admin/(?:(?:20[1-9]|21[0-8])/index\\.html)?\\z");
    public static boolean isRestricted() { return true; }
    public static boolean allowed(String value) {
        return value != null && value.length() <= 300 && (URL.matcher(value).matches() || SKILQON.matcher(value).matches());
    }
}
