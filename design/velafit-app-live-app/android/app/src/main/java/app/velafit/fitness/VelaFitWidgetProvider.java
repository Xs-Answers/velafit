package app.velafit.fitness;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/**
 * VelaFit Home Screen AppWidget: quick calorie budget + 1-tap AI food scan entry.
 */
public class VelaFitWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_velafit_summary);

            Intent scanIntent = new Intent(context, MainActivity.class);
            scanIntent.putExtra("velafit_route", "/scan?source=camera");
            scanIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent scanPi = PendingIntent.getActivity(
                context,
                1001,
                scanIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_btn_scan, scanPi);

            Intent homeIntent = new Intent(context, MainActivity.class);
            homeIntent.putExtra("velafit_route", "/");
            homeIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent homePi = PendingIntent.getActivity(
                context,
                1002,
                homeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(R.id.widget_root, homePi);

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }
}
