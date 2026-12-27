# The JS bridge uses WebViewCompat.addWebMessageListener (no @JavascriptInterface),
# and reflection only targets Android framework classes, so no app keep rules are
# needed. AndroidX libraries ship their own consumer rules.

# Keep readable line numbers in release crash traces (decode with mapping.txt).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
