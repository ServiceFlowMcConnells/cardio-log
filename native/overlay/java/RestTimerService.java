package ie.traininglog.app;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Keeps the rest notification's progress line moving: Android notifications can't animate a bar on their
 * own (only the countdown digits tick by themselves), so this redraws it once a second for the length of
 * the rest, including with the screen locked. It stops itself when the rest ends or is skipped; the
 * end-of-rest alarm is separate (RestAlarmReceiver) and doesn't depend on it.
 */
public class RestTimerService extends Service {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean foreground = false;

    /** Start (or nudge) the service. Returns false if Android wouldn't allow it, so the caller can fall back. */
    static boolean run(Context ctx) {
        try {
            ContextCompat.startForegroundService(ctx, new Intent(ctx, RestTimerService.class));
            return true;
        } catch (RuntimeException e) {
            // ForegroundServiceStartNotAllowedException (background start on Android 12+) and the like
            return false;
        }
    }

    static void halt(Context ctx) {
        ctx.stopService(new Intent(ctx, RestTimerService.class));
    }

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!draw()) { stopSelf(); return; }
            handler.postDelayed(this, 1000);
        }
    };

    /** Redraw the notification; false when there's no rest running any more. */
    private boolean draw() {
        SharedPreferences p = RestTimerCore.prefs(this);
        long endAt = p.getLong("endAt", 0);
        if (endAt <= System.currentTimeMillis()) return false;
        Notification n = RestTimerCore.build(this, endAt, p.getString("body", ""), true);
        if (!foreground) {
            int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
            try {
                ServiceCompat.startForeground(this, RestTimerCore.ID_COUNTDOWN, n, type);
                foreground = true;
            } catch (RuntimeException e) {
                // Not allowed: show it as a plain notification instead (digits still count down)
                try { NotificationManagerCompat.from(this).notify(RestTimerCore.ID_COUNTDOWN, RestTimerCore.build(this, endAt, p.getString("body", ""), false)); } catch (SecurityException ignored) { }
                return false;
            }
        } else {
            try { NotificationManagerCompat.from(this).notify(RestTimerCore.ID_COUNTDOWN, n); } catch (SecurityException ignored) { }
        }
        return true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        handler.removeCallbacks(tick);
        if (!draw()) {
            // startForegroundService() must be answered with startForeground(); if the rest already ended, do so briefly
            if (!foreground) {
                try {
                    int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
                    ServiceCompat.startForeground(this, RestTimerCore.ID_COUNTDOWN, RestTimerCore.build(this, System.currentTimeMillis() + 1000, "", true), type);
                } catch (RuntimeException ignored) { }
            }
            stopSelf();
            return START_NOT_STICKY;
        }
        handler.postDelayed(tick, 1000);
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tick);
        // Leave the notification to whoever stopped us (the alarm swaps it for "Rest over"; Skip clears it)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
