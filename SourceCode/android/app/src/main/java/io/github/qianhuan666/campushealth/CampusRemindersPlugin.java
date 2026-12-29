package io.github.qianhuan666.campushealth;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import org.json.JSONArray;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "CampusReminders", permissions = {
    @Permission(alias = "notices", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class CampusRemindersPlugin extends Plugin {
    @Override
    public void load() {
        ReminderReceiver.createChannels(getContext());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (!ReminderReceiver.OPEN.equals(intent.getAction())) return;
        JSObject event = new JSObject();
        event.put("session", intent.getStringExtra("session"));
        event.put("kind", intent.getStringExtra("kind"));
        notifyListeners("openTimer", event, true);
        intent.removeExtra("session");
    }

    private boolean allowed(String id, boolean checkSound) {
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel channel = getContext().getSystemService(NotificationManager.class)
            .getNotificationChannel(id);
        return channel != null && channel.getImportance() > NotificationManager.IMPORTANCE_NONE
            && (!checkSound || (channel.getSound() != null && channel.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT));
    }

    private JSObject status() {
        JSObject result = new JSObject();
        result.put("granted", getContext().getSystemService(NotificationManager.class).areNotificationsEnabled());
        result.put("exact", ReminderReceiver.exact(getContext()));
        result.put("nap", allowed(ReminderReceiver.NAP, true));
        result.put("study", allowed(ReminderReceiver.STUDY, false));
        result.put("silent", allowed(ReminderReceiver.SILENT, false));
        for (String kind : new String[]{"activity", "plan", "course", "bed", "care"}) {
            result.put(kind, allowed(ReminderReceiver.channel(kind), false));
        }
        return result;
    }

    @PluginMethod
    public void requestNotices(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && !getContext().getSystemService(NotificationManager.class).areNotificationsEnabled()) {
            requestPermissionForAlias("notices", call, "afterRequest");
        } else {
            call.resolve(status());
        }
    }

    @PermissionCallback
    private void afterRequest(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void settings(PluginCall call) {
        String name = getContext().getPackageName();
        Uri uri = Uri.parse("package:" + name);
        Intent intent;
        if (call.getBoolean("exact", false) && Build.VERSION.SDK_INT >= 31) {
            intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, uri);
        } else if (Build.VERSION.SDK_INT >= 26) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, name);
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri);
        }
        try {
            try {
                getActivity().startActivity(intent);
            } catch (ActivityNotFoundException unavailable) {
                getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, uri));
            }
            call.resolve();
        } catch (RuntimeException ex) {
            call.reject("请从系统设置打开本应用的权限页面", ex);
        }
    }

    @PluginMethod
    public void sync(PluginCall call) {
        try {
            JSONArray requested = new JSONArray();
            if (call.getString("kind") != null) requested.put(call.getData());
            JSONArray extras = call.getData().optJSONArray("items");
            if (extras != null) {
                for (int i = 0; i < extras.length(); i++) requested.put(extras.optJSONObject(i));
            }
            int count = ReminderReceiver.update(getContext(), requested);
            JSObject access = status();
            access.put("count", count);
            call.resolve(access);
        } catch (RuntimeException ex) {
            call.reject("系统提醒未能安排", ex);
        }
    }
}
