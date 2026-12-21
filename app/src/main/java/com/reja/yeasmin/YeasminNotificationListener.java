package com.reja.yeasmin;
import android.service.notification.NotificationListenerService; import android.service.notification.StatusBarNotification;
public class YeasminNotificationListener extends NotificationListenerService {
 @Override public void onNotificationPosted(StatusBarNotification s){ if(s==null||s.getNotification()==null)return; CharSequence t=s.getNotification().extras.getCharSequence("android.title"), x=s.getNotification().extras.getCharSequence("android.text"); String line=(t==null?"":t.toString())+": "+(x==null?"":x.toString()); getSharedPreferences("yeasmin_notifications",0).edit().putString("last",line).putLong("time",System.currentTimeMillis()).apply(); }
}