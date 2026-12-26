package io.github.qianhuan666.campushealth;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationCompat;
import java.util.UUID;

/** Only one session can run. Keep one pending alarm and no task titles or health records. */
public class ReminderReceiver extends BroadcastReceiver {
    static final String NAP = "campus_nap";
    static final String STUDY = "campus_study";
    static final String SILENT = "campus_silent";
    static final String OPEN = "io.github.qianhuan666.campushealth.OPEN_TIMER";
    private static final int ID = 3107;
    static volatile boolean foreground;

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel nap = new NotificationChannel(NAP, "午休闹钟", NotificationManager.IMPORTANCE_HIGH);
        nap.setSound(Settings.System.DEFAULT_ALARM_ALERT_URI, new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        manager.createNotificationChannel(nap);
        manager.createNotificationChannel(new NotificationChannel(STUDY, "学习与短休", NotificationManager.IMPORTANCE_DEFAULT));
        NotificationChannel silent = new NotificationChannel(SILENT, "安静提醒", NotificationManager.IMPORTANCE_LOW);
        silent.setSound(null, null);
        silent.enableVibration(false);
        manager.createNotificationChannel(silent);
    }

    static boolean exact(Context context) {
        return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    static void dismiss(Context context) {
        context.getSystemService(NotificationManager.class).cancel(ID);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("campus_timer", Context.MODE_PRIVATE);
    }

    private static PendingIntent open(Context context, String session) {
        Intent click = new Intent(context, MainActivity.class).setAction(OPEN)
            .putExtra("session", session).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, ID, click,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // A cancelled broadcast can already be in flight. Check a fresh token before posting.
    static synchronized void replace(Context context, String kind, String session, long due, boolean silent) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        Intent intent = new Intent(context, ReminderReceiver.class);
        PendingIntent old = PendingIntent.getBroadcast(context, ID, intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_NO_CREATE);
        if (old != null) {
            alarms.cancel(old);
            old.cancel();
        }
        prefs(context).edit().remove("token").apply();
        dismiss(context);
        if (kind == null || session == null || due <= System.currentTimeMillis()) return;
        String token = UUID.randomUUID().toString();
        intent.putExtra("kind", kind).putExtra("session", session).putExtra("token", token)
            .putExtra("silent", silent);
        PendingIntent tick = PendingIntent.getBroadcast(context, ID, intent, PendingIntent.FLAG_IMMUTABLE);
        if (!exact(context)) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, tick);
        } else if ("nap".equals(kind) && !silent) {
            alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(due, open(context, session)), tick);
        } else {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, tick);
        }
        prefs(context).edit().putString("token", token).apply();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        synchronized (ReminderReceiver.class) {
            String token = prefs(context).getString("token", null);
            if (token == null || !token.equals(intent.getStringExtra("token"))) return;
            prefs(context).edit().remove("token").apply();
            // The visible WebView already presents the timer and its foreground chime.
            if (foreground && context.getSystemService(PowerManager.class).isInteractive()
                    && !context.getSystemService(KeyguardManager.class).isKeyguardLocked()) return;
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (!manager.areNotificationsEnabled()) return;
            String kind = intent.getStringExtra("kind");
            boolean nap = "nap".equals(kind);
            boolean study = "study".equals(kind);
            boolean silent = intent.getBooleanExtra("silent", true);
            String channel = silent ? SILENT : nap ? NAP : STUDY;
            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_reminder)
                .setContentTitle(nap ? "午休时间到了" : study ? "学习休息提醒" : "短休结束了")
                .setContentText(nap ? "慢慢起身，轻触核对午休记录。" : study ? "做完手头这一步，歇一会儿吧。" : "轻触返回，继续刚才的任务。")
                .setContentIntent(open(context, intent.getStringExtra("session")))
                .setAutoCancel(true)
                .setTimeoutAfter(nap ? 60000L : 600000L)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setCategory(nap && !silent ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
                .setPriority(silent ? NotificationCompat.PRIORITY_LOW : nap ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT);
            if (silent) builder.setSilent(true);
            else if (Build.VERSION.SDK_INT < 26) {
                if (nap) builder.setSound(Settings.System.DEFAULT_ALARM_ALERT_URI, AudioManager.STREAM_ALARM);
                else builder.setDefaults(Notification.DEFAULT_SOUND);
            }
            Notification notice = builder.build();
            // Timeout is available from API 26. Older devices should ring only once.
            if (nap && !silent && Build.VERSION.SDK_INT >= 26) notice.flags |= Notification.FLAG_INSISTENT;
            try {
                manager.notify(ID, notice);
            } catch (SecurityException ignored) {
                // Notification access may have been revoked after scheduling.
            }
        }
    }
}
