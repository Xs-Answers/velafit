package app.velafit.fitness;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

public class MainActivity extends BridgeActivity {

    private static final int VELAFIT_PORCELAIN_BG = Color.parseColor("#F5F6FA");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Install AndroidX SplashScreen transition before super.onCreate
        SplashScreen.installSplashScreen(this);

        // Register built-in VelaFitNative Capacitor plugin before Bridge initialization
        registerPlugin(VelaFitNativePlugin.class);

        super.onCreate(savedInstanceState);

        // Enable full edge-to-edge immersive system bars
        EdgeToEdge.enable(this);

        View decorView = getWindow().getDecorView();
        decorView.setBackgroundColor(VELAFIT_PORCELAIN_BG);

        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(getWindow(), decorView);
        if (insetsController != null) {
            // Dark status bar & navigation bar icons on VelaFit's light porcelain (#F5F6FA) surface
            insetsController.setAppearanceLightStatusBars(true);
            insetsController.setAppearanceLightNavigationBars(true);
        }

        // Paint WebView surface to #F5F6FA to eliminate first-frame black flash
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(VELAFIT_PORCELAIN_BG);
        }

        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    /**
     * Handles Android ACTION_SEND (image/*) from takeout apps or gallery,
     * and widget deep-link extras (velafit_route), forwarding cleanly to the WebView.
     */
    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;

        String widgetRoute = intent.getStringExtra("velafit_route");
        if (widgetRoute != null && !widgetRoute.isEmpty()) {
            dispatchJsLater("window.dispatchEvent(new CustomEvent('velafit:navigate', { detail: { route: '" + widgetRoute + "' } }));");
        }

        if (Intent.ACTION_SEND.equals(intent.getAction()) && intent.getType() != null && intent.getType().startsWith("image/")) {
            Uri imageUri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
                : intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (imageUri != null) {
                new Thread(() -> {
                    String dataUrl = readScaledDataUrl(imageUri);
                    if (dataUrl != null) {
                        String js = "window.__velafitPendingSharedImage = '" + dataUrl + "';"
                            + "window.dispatchEvent(new CustomEvent('velafit:shared-image', { detail: { dataUrl: window.__velafitPendingSharedImage } }));";
                        dispatchJsLater(js);
                    }
                }).start();
            }
        }
    }

    private String readScaledDataUrl(Uri uri) {
        try (InputStream in = getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            Bitmap orig = BitmapFactory.decodeStream(in);
            if (orig == null) return null;
            int maxDim = 1024;
            int w = orig.getWidth();
            int h = orig.getHeight();
            Bitmap scaled = orig;
            if (w > maxDim || h > maxDim) {
                float ratio = Math.min((float) maxDim / w, (float) maxDim / h);
                scaled = Bitmap.createScaledBitmap(orig, Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)), true);
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            scaled.compress(Bitmap.CompressFormat.JPEG, 82, baos);
            if (scaled != orig) scaled.recycle();
            orig.recycle();
            String b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            return "data:image/jpeg;base64," + b64;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void dispatchJsLater(String js) {
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        }, 500);
    }
}
