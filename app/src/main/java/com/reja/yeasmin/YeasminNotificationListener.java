package com.reja.yeasmin;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.content.SharedPreferences;
import android.os.Bundle;
public class YeasminNotificationListener extends NotificationListenerService {
    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if(sbn==null||sbn.getNotification()==null)return;
        Bundle e=sbn.getNotification().extras;
        CharSequence title=e.getCharSequence("android.title"), text=e.getCharSequence("android.text");
        if(title==null&&text==null)return;
        // Opt-in notification access; keep a short local preview only.
        SharedPreferences p=getSharedPreferences("notification_preview",MODE_PRIVATE);
        p.edit().putString("latest",String.valueOf(title)+"\n"+String.valueOf(text)).apply();
    }
}
