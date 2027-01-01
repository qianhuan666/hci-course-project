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
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationCompat;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;

/** Each pending event has a separate identity. Only opaque IDs and timing cross the bridge. */
public class ReminderReceiver extends BroadcastReceiver {
    static final String NAP = "campus_nap";
    static final String STUDY = "campus_study";
    static final String SILENT = "campus_silent";
    static final String OPEN = "io.github.qianhuan666.campushealth.OPEN_TIMER";
    // Keep the retired course slot reserved so existing notification IDs stay stable.
    private static final String[] KINDS = {"study","break","nap","activity","turn","plan",null,"bed","care"};
    private static final int ID = 3107;
    private static final String EVENTS = "pending_v2";
    static volatile boolean foreground;

    static int index(String kind) {
        for (int i = 0; i < KINDS.length; i++) if (KINDS[i] != null && KINDS[i].equals(kind)) return i;
        return -1;
    }

    static String channel(String kind) {
        switch (kind) {
            case "study": case "break": return STUDY;
            case "nap": return NAP;
            case "turn": case "activity": return "campus_activity";
            default: return "campus_" + kind;
        }
    }

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel nap = new NotificationChannel(NAP, "午休闹钟", NotificationManager.IMPORTANCE_HIGH);
        nap.setSound(Settings.System.DEFAULT_ALARM_ALERT_URI, new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        manager.createNotificationChannel(nap);
        addChannel(manager, "study", "学习与短休");
        addChannel(manager, "activity", "运动与折返");
        addChannel(manager, "plan", "今日健康计划");
        if (manager.getNotificationChannel("campus_course") != null) manager.deleteNotificationChannel("campus_course");
        addChannel(manager, "bed", "睡前收尾");
        addChannel(manager, "care", "杉团关怀");
        NotificationChannel silent = new NotificationChannel(SILENT, "安静提醒", NotificationManager.IMPORTANCE_LOW);
        silent.setSound(null, null);
        silent.enableVibration(false);
        manager.createNotificationChannel(silent);
    }

    private static void addChannel(NotificationManager manager, String kind, String title) {
        manager.createNotificationChannel(new NotificationChannel(channel(kind), title, NotificationManager.IMPORTANCE_DEFAULT));
    }

    static boolean exact(Context context) {
        return Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    static void dismiss(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (int i = 0; i < KINDS.length; i++) manager.cancel(ID + i);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("campus_timer", Context.MODE_PRIVATE);
    }

    private static PendingIntent open(Context context, JSONObject item) {
        String kind = item.optString("kind");
        Intent click = new Intent(context, MainActivity.class).setAction(OPEN)
            .putExtra("kind", kind).putExtra("session", item.optString("session"))
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, ID + index(kind), click,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent tick(Context context, String token, int flags) {
        Intent event = new Intent(context, ReminderReceiver.class)
            .setData(Uri.fromParts("campus-reminder", token, null));
        return PendingIntent.getBroadcast(context, ID, event, PendingIntent.FLAG_IMMUTABLE | flags);
    }

    private static void schedule(Context context, JSONObject item) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        long due = item.optLong("due");
        PendingIntent event = tick(context, item.optString("token"), 0);
        if (exact(context)) {
            try {
                if ("nap".equals(item.optString("kind")) && !item.optBoolean("silent", true)) {
                    alarms.setAlarmClock(new AlarmManager.AlarmClockInfo(due, open(context, item)), event);
                } else {
                    alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, event);
                }
                return;
            } catch (SecurityException revoked) {
                // Permission can change between checking it and registering the alarm.
            }
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, event);
    }

    private static JSONArray read(SharedPreferences store) {
        try {
            return new JSONArray(store.getString(EVENTS, "[]"));
        } catch (JSONException corrupt) {
            return new JSONArray();
        }
    }

    private static void cancel(Context context, PendingIntent event) {
        if (event == null) return;
        context.getSystemService(AlarmManager.class).cancel(event);
        event.cancel();
    }

    // Preserve matching alarms so navigating between screens cannot postpone a wakeup.
    static synchronized int sync(Context context, JSONArray wanted, boolean restore) {
        SharedPreferences store = prefs(context);
        if (store.contains("token")) {
            cancel(context, PendingIntent.getBroadcast(context, ID, new Intent(context, ReminderReceiver.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_NO_CREATE));
            store.edit().remove("token").apply();
        }
        JSONArray old = read(store);
        JSONArray next = new JSONArray();
        JSONArray pending = new JSONArray();
        long now = System.currentTimeMillis();
        boolean exact = exact(context);
        boolean granted = context.getSystemService(NotificationManager.class).areNotificationsEnabled();
        if (!restore && foreground) dismiss(context);
        for (int i = 0; granted && i < wanted.length() && next.length() < 97; i++) {
            JSONObject raw = wanted.optJSONObject(i);
            if (raw == null) continue;
            String kind = raw.optString("kind");
            String session = raw.optString("session");
            long due = raw.optLong("due");
            boolean silent = raw.optBoolean("silent", true);
            long expires = raw.optLong("expires", due + ("nap".equals(kind) ? 300000L : 600000L));
            if (index(kind) < 0 || session.isEmpty() || session.length() > 200 || due <= now || expires <= due) continue;
            JSONObject kept = null;
            if (!restore && store.getBoolean("exact", false) == exact) {
                for (int j = 0; j < old.length(); j++) {
                    JSONObject prior = old.optJSONObject(j);
                    if (prior != null && prior.optLong("due") == due && prior.optLong("expires") == expires
                            && kind.equals(prior.optString("kind")) && session.equals(prior.optString("session"))
                            && prior.optBoolean("silent") == silent) {
                        kept = prior;
                        old.remove(j);
                        break;
                    }
                }
            }
            if (kept != null) {
                next.put(kept);
                continue;
            }
            try {
                JSONObject item = new JSONObject().put("kind", kind).put("session", session)
                    .put("due", due).put("expires", expires).put("silent", silent)
                    .put("token", UUID.randomUUID().toString());
                pending.put(item);
                next.put(item);
            } catch (JSONException invalid) {
                throw new IllegalArgumentException(invalid);
            }
        }
        for (int i = 0; i < old.length(); i++) {
            JSONObject item = old.optJSONObject(i);
            if (item != null) cancel(context, tick(context, item.optString("token"), PendingIntent.FLAG_NO_CREATE));
        }
        // Persist before registration. A failed batch is re-armed in full on the next sync.
        store.edit().putString(EVENTS, next.toString()).putBoolean("exact", exact).putBoolean("retry", true).apply();
        for (int i = 0; i < pending.length(); i++) schedule(context, pending.optJSONObject(i));
        store.edit().remove("retry").apply();
        return next.length();
    }

    static int update(Context context, JSONArray wanted) {
        return sync(context, wanted, prefs(context).getBoolean("retry", false));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        synchronized (ReminderReceiver.class) {
            String action = intent.getAction();
            if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                    || AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action)) {
                try {
                    createChannels(context);
                    sync(context, read(prefs(context)), true);
                } catch (RuntimeException failure) {
                    prefs(context).edit().putBoolean("retry", true).apply();
                }
                return;
            }
            if (intent.getData() == null) return;
            String token = intent.getData().getSchemeSpecificPart();
            SharedPreferences store = prefs(context);
            JSONArray list = read(store);
            for (int i = 0; i < list.length(); i++) {
                JSONObject item = list.optJSONObject(i);
                if (item == null || !item.optString("token").equals(token)) continue;
                list.remove(i);
                store.edit().putString(EVENTS, list.toString()).apply();
                if (item.optLong("expires") <= System.currentTimeMillis()) return;
                if (foreground && context.getSystemService(PowerManager.class).isInteractive()
                        && !context.getSystemService(KeyguardManager.class).isKeyguardLocked()) return;
                post(context, item);
                return;
            }
        }
    }

    private static void post(Context context, JSONObject item) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return;
        String kind = item.optString("kind");
        if (index(kind) < 0) return;
        boolean nap = "nap".equals(kind);
        boolean silent = item.optBoolean("silent", true);
        // A muted scene must not bypass a category the user disabled in Android settings.
        if (silent && Build.VERSION.SDK_INT >= 26) {
            NotificationChannel source = manager.getNotificationChannel(channel(kind));
            if (source == null || source.getImportance() == NotificationManager.IMPORTANCE_NONE) return;
        }
        String title, body;
        switch (kind) {
            case "nap": title = "午休时间到了"; body = "轻触返回，核对午休记录。"; break;
            case "study": title = "学习休息提醒"; body = "做完手头这一步，歇一会儿吧。"; break;
            case "break": title = "短休结束了"; body = "轻触返回，继续刚才的任务。"; break;
            case "activity": title = "运动计时到点"; body = "轻触查看进度并核对记录。"; break;
            case "turn": title = "步行折返提醒"; body = "已到预计折返时间，请按实际情况决定。"; break;
            case "plan": title = "健康计划提醒"; body = "有一项安排已到时间，轻触查看。"; break;
            case "bed": title = "睡前收尾提醒"; body = "轻触打开睡前收尾。"; break;
            case "care": title = "杉团提醒"; body = "有一条日常建议，轻触查看。"; break;
            default: return;
        }
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, silent ? SILENT : channel(kind))
            .setSmallIcon(R.drawable.ic_reminder).setContentTitle(title).setContentText(body)
            .setContentIntent(open(context, item)).setAutoCancel(true)
            .setTimeoutAfter(Math.max(1L, Math.min(nap ? 60000L : 600000L, item.optLong("expires") - System.currentTimeMillis())))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setCategory(nap && !silent ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_REMINDER)
            .setPriority(silent ? NotificationCompat.PRIORITY_LOW : nap ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT);
        if (silent) builder.setSilent(true);
        else if (Build.VERSION.SDK_INT < 26) {
            if (nap) builder.setSound(Settings.System.DEFAULT_ALARM_ALERT_URI, AudioManager.STREAM_ALARM);
            else builder.setDefaults(Notification.DEFAULT_SOUND);
        }
        Notification notice = builder.build();
        if (nap && !silent && Build.VERSION.SDK_INT >= 26) notice.flags |= Notification.FLAG_INSISTENT;
        try {
            manager.notify(ID + index(kind), notice);
        } catch (SecurityException revoked) {
            // Notification access may have been revoked after scheduling.
        }
    }
}
