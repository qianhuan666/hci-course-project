package io.github.qianhuan666.campushealth;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CampusRemindersPlugin.class);
        super.onCreate(savedInstanceState);
        // An edge swipe temporarily reveals the bars without leaving immersive mode.
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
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
