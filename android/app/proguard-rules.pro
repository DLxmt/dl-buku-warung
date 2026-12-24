# Buku Warung - aturan keep aman untuk minify (debug & release).
# Capacitor menjembatani JS <-> Java lewat refleksi/annotation, jadi kelas
# plugin dan bridge tidak boleh diobfuscate/dibuang.
-keep class com.getcapacitor.** { *; }
-keep class com.dl.bukuwarung.** { *; }
-keepattributes *Annotation*
-keepattributes Signature
-keepattributes InnerClasses
-keepattributes EnclosingMethod
# Plugin Capacitor (Filesystem, Share, GenericOAuth2/AppAuth)
-keep class com.capacitorjs.plugins.** { *; }
-keep class **.GenericOAuth2** { *; }
-keep class net.openid.appauth.** { *; }
-dontwarn net.openid.appauth.**
# AndroidX / splash / coordinator
-keep class androidx.core.splashscreen.** { *; }
-dontwarn androidx.**

# Google Identity Services (pemilih akun native)
-keep class com.google.android.gms.** { *; }
-dontwarn com.google.android.gms.**
