package io.github.qianhuan666.campushealth;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CampusRemindersPlugin.class);
        super.onCreate(savedInstanceState);
    }
    @Override
    public void onResume() {
        super.onResume();
        ReminderReceiver.foreground = true;
        ReminderReceiver.dismiss(this);
    }

    @Override
    public void onPause() {
        ReminderReceiver.foreground = false;
        super.onPause();
    }
}
