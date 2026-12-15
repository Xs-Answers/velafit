package app.velafit.fitness;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Resources;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;

import androidx.annotation.Keep;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Built-in zero-dependency native Capacitor plugin for VelaFit Android.
 * Matches src/lib/native.ts registerPlugin<VelaFitNativePlugin>('VelaFitNative') 100%.
 */
@Keep
@CapacitorPlugin(name = "VelaFitNative")
public class VelaFitNativePlugin extends Plugin {

    private static final String HEALTH_CONNECT_PACKAGE = "com.google.android.apps.healthdata";
    private static final String ACTION_HEALTH_HOME_SETTINGS = "android.health.connect.action.HEALTH_HOME_SETTINGS";
    private static final String ACTION_SHOW_PERMISSIONS_RATIONALE = "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE";

    private static final String REST_CHANNEL_ID = "velafit_workout_rest";
    private static final int REST_NOTIFICATION_ID = 2001;
    private static final int REQ_POST_NOTIFICATIONS = 9101;

    private static final Map<String, String> ICON_ALIASES;

    static {
        Map<String, String> map = new LinkedHashMap<>();
        map.put("default", "app.velafit.fitness.MainActivityDefault");
        map.put("marshmallow", "app.velafit.fitness.MainActivityMarshmallow");
        map.put("orange", "app.velafit.fitness.MainActivityOrange");
        map.put("glass", "app.velafit.fitness.MainActivityGlass");
        map.put("aurora", "app.velafit.fitness.MainActivityAurora");
        map.put("mint", "app.velafit.fitness.MainActivityMint");
        map.put("festive", "app.velafit.fitness.MainActivityFestive");
        map.put("gold", "app.velafit.fitness.MainActivityGold");
        map.put("obsidian", "app.velafit.fitness.MainActivityObsidian");
        map.put("flat", "app.velafit.fitness.MainActivityFlat");
        ICON_ALIASES = Collections.unmodifiableMap(map);
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable restFinishRunnable;

    @Override
    public void load() {
        super.load();
        ensureRestNotificationChannel();
    }

    @Override
    protected void handleOnDestroy() {
        if (restFinishRunnable != null) {
            mainHandler.removeCallbacks(restFinishRunnable);
            restFinishRunnable = null;
        }
        super.handleOnDestroy();
    }

    @Keep
    @PluginMethod
    public void getSystemInfo(PluginCall call) {
        Context context = getContext();
        JSObject ret = new JSObject();
        ret.put("isNativeAndroid", true);
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        ret.put("statusBarHeightDp", resolveStatusBarHeightDp(context));
        ret.put("activeIconAlias", resolveActiveIconAlias(context));
        ret.put("healthConnectInstalled", isHealthConnectPackageInstalled(context));
        call.resolve(ret);
    }

    @Keep
    @PluginMethod
    public void haptic(PluginCall call) {
        final String style = call.getString("style", "light");
        Context context = getContext();

        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                View decor = activity.getWindow() != null ? activity.getWindow().getDecorView() : null;
                if (decor != null) {
                    int feedbackConstant = mapHapticFeedbackConstant(style);
                    decor.performHapticFeedback(feedbackConstant);
                }
            });
        }

        try {
            Vibrator vibrator = getSystemVibrator(context);
            if (vibrator != null && vibrator.hasVibrator()) {
                VibrationEffect effect = buildVibrationEffect(style);
                if (effect != null) {
                    vibrator.vibrate(effect);
                }
            }
        } catch (Exception ignored) {
            // Ignore hardware/ROM restrictions safely
        }

        call.resolve();
    }

    @Keep
    @PluginMethod
    public void setAppIcon(PluginCall call) {
        String rawAlias = call.getString("alias", "default");
        String alias = rawAlias == null ? "default" : rawAlias.trim().toLowerCase(Locale.ROOT);

        JSObject ret = new JSObject();
        if (!ICON_ALIASES.containsKey(alias)) {
            ret.put("ok", false);
            ret.put("alias", alias);
            call.resolve(ret);
            return;
        }

        Context context = getContext();
        PackageManager pm = context.getPackageManager();
        String pkg = context.getPackageName();
        String targetClass = ICON_ALIASES.get(alias);

        try {
            // Enable the target activity-alias first so launcher never observes zero active icons
            if (targetClass != null) {
                pm.setComponentEnabledSetting(
                    new ComponentName(pkg, targetClass),
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
                );
            }

            // Explicitly disable all other aliases (including MainActivityDefault when not selected)
            for (Map.Entry<String, String> entry : ICON_ALIASES.entrySet()) {
                if (!entry.getKey().equals(alias)) {
                    pm.setComponentEnabledSetting(
                        new ComponentName(pkg, entry.getValue()),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP
                    );
                }
            }

            ret.put("ok", true);
            ret.put("alias", alias);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("ok", false);
            ret.put("alias", alias);
            call.resolve(ret);
        }
    }

    @Keep
    @PluginMethod
    public void startRestNotification(PluginCall call) {
        int seconds = Math.max(1, call.getInt("seconds", 60));
        final String title = call.getString("title", "组间休息");
        final String subtitle = call.getString("subtitle", "休息结束后继续下一组训练");

        Context context = getContext();
        ensureRestNotificationChannel();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                Activity activity = getActivity();
                if (activity != null) {
                    ActivityCompat.requestPermissions(
                        activity,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                    );
                }
                call.resolve();
                return;
            }
        }

        if (restFinishRunnable != null) {
            mainHandler.removeCallbacks(restFinishRunnable);
            restFinishRunnable = null;
        }

        long endAtMillis = System.currentTimeMillis() + (seconds * 1000L);
        PendingIntent contentIntent = buildMainActivityPendingIntent(context);

        Notification countdownNotification = new NotificationCompat.Builder(context, REST_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_velafit)
            .setColor(0xFF0B1A33)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setWhen(endAtMillis)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(contentIntent)
            .build();

        postNotificationSafely(context, REST_NOTIFICATION_ID, countdownNotification);

        restFinishRunnable = () -> {
            restFinishRunnable = null;
            Context appCtx = getContext();
            if (appCtx == null) {
                return;
            }

            Notification doneNotification = new NotificationCompat.Builder(appCtx, REST_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_velafit)
                .setColor(0xFF6B85F8)
                .setContentTitle(title + " · 休息结束")
                .setContentText("准备开始下一组训练！")
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setUsesChronometer(false)
                .setOngoing(false)
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(buildMainActivityPendingIntent(appCtx))
                .build();

            postNotificationSafely(appCtx, REST_NOTIFICATION_ID, doneNotification);

            try {
                Vibrator vibrator = getSystemVibrator(appCtx);
                if (vibrator != null && vibrator.hasVibrator()) {
                    vibrator.vibrate(buildVibrationEffect("success"));
                }
            } catch (Exception ignored) {
                // Ignore vibration restrictions
            }
        };

        mainHandler.postDelayed(restFinishRunnable, seconds * 1000L);
        call.resolve();
    }

    @Keep
    @PluginMethod
    public void cancelRestNotification(PluginCall call) {
        if (restFinishRunnable != null) {
            mainHandler.removeCallbacks(restFinishRunnable);
            restFinishRunnable = null;
        }
        try {
            NotificationManagerCompat.from(getContext()).cancel(REST_NOTIFICATION_ID);
        } catch (Exception ignored) {
            // Ignore
        }
        call.resolve();
    }

    @Keep
    @PluginMethod
    public void sharePoster(PluginCall call) {
        String dataUrl = call.getString("dataUrl", "");
        String title = call.getString("title", "VelaFit · 吃与练");
        String text = call.getString("text", "");

        JSObject ret = new JSObject();
        if (dataUrl == null || dataUrl.isEmpty()) {
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }

        try {
            int commaIdx = dataUrl.indexOf(',');
            String base64Payload = commaIdx >= 0 ? dataUrl.substring(commaIdx + 1) : dataUrl;
            byte[] pngBytes = Base64.decode(base64Payload, Base64.DEFAULT);

            Context context = getContext();
            File posterDir = new File(context.getCacheDir(), "shared_posters");
            if (!posterDir.exists() && !posterDir.mkdirs()) {
                ret.put("ok", false);
                call.resolve(ret);
                return;
            }

            File posterFile = new File(posterDir, "velafit_poster.png");
            try (FileOutputStream fos = new FileOutputStream(posterFile, false)) {
                fos.write(pngBytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                posterFile
            );

            Intent shareIntent = new Intent(Intent.ACTION_SEND);
            shareIntent.setType("image/png");
            shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            if (title != null && !title.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                shareIntent.putExtra(Intent.EXTRA_TITLE, title);
            }
            if (text != null && !text.isEmpty()) {
                shareIntent.putExtra(Intent.EXTRA_TEXT, text);
            }
            shareIntent.setClipData(ClipData.newRawUri(title != null ? title : "VelaFit Poster", contentUri));
            shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(shareIntent, title != null ? title : "分享打卡海报");
            Activity activity = getActivity();
            if (activity != null) {
                activity.startActivity(chooser);
            } else {
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(chooser);
            }

            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("ok", false);
            call.resolve(ret);
        }
    }

    @Keep
    @PluginMethod
    public void openHealthConnect(PluginCall call) {
        Context context = getContext();
        PackageManager pm = context.getPackageManager();
        boolean installed = isHealthConnectPackageInstalled(context);

        JSObject ret = new JSObject();
        try {
            Intent launchTarget = null;

            // 1. Prefer Health Connect permissions/settings rationale or home settings intent
            Intent rationaleIntent = new Intent(ACTION_SHOW_PERMISSIONS_RATIONALE);
            rationaleIntent.setPackage(HEALTH_CONNECT_PACKAGE);
            if (rationaleIntent.resolveActivity(pm) != null) {
                launchTarget = rationaleIntent;
            }

            if (launchTarget == null && installed) {
                launchTarget = pm.getLaunchIntentForPackage(HEALTH_CONNECT_PACKAGE);
            }

            if (launchTarget == null) {
                Intent systemHcIntent = new Intent(ACTION_HEALTH_HOME_SETTINGS);
                if (systemHcIntent.resolveActivity(pm) != null) {
                    launchTarget = systemHcIntent;
                    installed = true;
                }
            }

            if (launchTarget != null) {
                startExternalIntent(launchTarget);
                ret.put("ok", true);
                ret.put("installed", true);
                call.resolve(ret);
                return;
            }

            // 2. Fallback to Play Store details URI (with HTTPS browser fallback if Play Store is absent)
            Intent marketIntent = new Intent(
                Intent.ACTION_VIEW,
                Uri.parse("market://details?id=" + HEALTH_CONNECT_PACKAGE)
            );
            if (marketIntent.resolveActivity(pm) != null) {
                startExternalIntent(marketIntent);
            } else {
                Intent webStoreIntent = new Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=" + HEALTH_CONNECT_PACKAGE)
                );
                startExternalIntent(webStoreIntent);
            }

            ret.put("ok", true);
            ret.put("installed", false);
            call.resolve(ret);
        } catch (Exception e) {
            ret.put("ok", false);
            ret.put("installed", installed);
            call.resolve(ret);
        }
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    private void startExternalIntent(Intent intent) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.startActivity(intent);
        } else {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
    }

    private boolean isHealthConnectPackageInstalled(Context context) {
        PackageManager pm = context.getPackageManager();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(HEALTH_CONNECT_PACKAGE, PackageManager.PackageInfoFlags.of(0));
            } else {
                pm.getPackageInfo(HEALTH_CONNECT_PACKAGE, 0);
            }
            return true;
        } catch (PackageManager.NameNotFoundException ignored) {
            // On Android 14+ Health Connect may be shipped as a framework system module
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                Intent systemHcIntent = new Intent(ACTION_HEALTH_HOME_SETTINGS);
                return systemHcIntent.resolveActivity(pm) != null;
            }
            return false;
        }
    }

    private int resolveStatusBarHeightDp(Context context) {
        Resources res = context.getResources();
        float density = res.getDisplayMetrics().density;
        if (density <= 0f) {
            density = 1f;
        }

        int px = 0;
        Activity activity = getActivity();
        if (activity != null && activity.getWindow() != null) {
            WindowInsetsCompat insetsCompat = ViewCompat.getRootWindowInsets(activity.getWindow().getDecorView());
            if (insetsCompat != null) {
                Insets statusInsets = insetsCompat.getInsets(WindowInsetsCompat.Type.statusBars());
                px = statusInsets.top;
            }
        }

        if (px <= 0) {
            int resId = res.getIdentifier("status_bar_height", "dimen", "android");
            if (resId > 0) {
                px = res.getDimensionPixelSize(resId);
            }
        }

        return px > 0 ? Math.round(px / density) : 24;
    }

    private String resolveActiveIconAlias(Context context) {
        PackageManager pm = context.getPackageManager();
        String pkg = context.getPackageName();
        for (Map.Entry<String, String> entry : ICON_ALIASES.entrySet()) {
            int state = pm.getComponentEnabledSetting(new ComponentName(pkg, entry.getValue()));
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) {
                return entry.getKey();
            }
        }
        return "default";
    }

    private Vibrator getSystemVibrator(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager vm = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return vm != null ? vm.getDefaultVibrator() : null;
        }
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }

    private int mapHapticFeedbackConstant(String style) {
        if (style == null) {
            return HapticFeedbackConstants.KEYBOARD_TAP;
        }
        switch (style) {
            case "tick":
                return HapticFeedbackConstants.CLOCK_TICK;
            case "heavy":
                return HapticFeedbackConstants.LONG_PRESS;
            case "success":
                return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.CONFIRM
                    : HapticFeedbackConstants.VIRTUAL_KEY;
            case "warning":
                return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.REJECT
                    : HapticFeedbackConstants.LONG_PRESS;
            case "medium":
                return HapticFeedbackConstants.CONTEXT_CLICK;
            case "light":
            default:
                return HapticFeedbackConstants.KEYBOARD_TAP;
        }
    }

    private VibrationEffect buildVibrationEffect(String style) {
        String s = style == null ? "light" : style;
        switch (s) {
            case "tick":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    return VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK);
                }
                return VibrationEffect.createOneShot(8L, 65);
            case "light":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    return VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK);
                }
                return VibrationEffect.createOneShot(14L, 100);
            case "medium":
                return VibrationEffect.createOneShot(20L, 160);
            case "heavy":
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    return VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK);
                }
                return VibrationEffect.createOneShot(32L, 255);
            case "success":
                return VibrationEffect.createWaveform(
                    new long[]{0L, 14L, 42L, 22L},
                    new int[]{0, 140, 0, 225},
                    -1
                );
            case "warning":
                return VibrationEffect.createWaveform(
                    new long[]{0L, 24L, 48L, 28L},
                    new int[]{0, 235, 0, 185},
                    -1
                );
            default:
                return VibrationEffect.createOneShot(14L, 100);
        }
    }

    private void ensureRestNotificationChannel() {
        Context context = getContext();
        if (context == null) {
            return;
        }
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            REST_CHANNEL_ID,
            "组间休息提醒",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("训练组间休息实时锁屏倒计时与到点震动提醒");
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    private PendingIntent buildMainActivityPendingIntent(Context context) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(
            context,
            REST_NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void postNotificationSafely(Context context, int id, Notification notification) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            NotificationManagerCompat.from(context).notify(id, notification);
        } catch (SecurityException ignored) {
            // Permission revoked at runtime
        }
    }
}
