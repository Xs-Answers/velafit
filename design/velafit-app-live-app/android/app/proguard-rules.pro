# VelaFit Android ProGuard / R8 configuration

# Keep readable source file & line numbers in stack traces
-keepattributes SourceFile,LineNumberTable
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep all VelaFit native classes and built-in VelaFitNativePlugin reflection methods
-keep class app.velafit.fitness.** { *; }

# Keep any class or member explicitly marked with @androidx.annotation.Keep
-keep @androidx.annotation.Keep class * { *; }
-keepclasseswithmembers class * {
    @androidx.annotation.Keep <methods>;
}
-keepclasseswithmembers class * {
    @androidx.annotation.Keep <fields>;
}

# Keep Capacitor bridge, plugin annotations, and all @PluginMethod entrypoints
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep public class * extends com.getcapacitor.Plugin {
    public <init>();
    @com.getcapacitor.PluginMethod public <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
