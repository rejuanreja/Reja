package com.reja.yeasmin;
import android.app.*; import android.content.*; import android.graphics.PixelFormat; import android.os.*; import android.provider.Settings; import android.view.*; import android.widget.*;
public class FloatingAssistantService extends Service {
 WindowManager wm; View bubble;
 @Override public IBinder onBind(Intent i){return null;}
 @Override public void onCreate(){super.onCreate(); if(!Settings.canDrawOverlays(this)){stopSelf();return;} wm=(WindowManager)getSystemService(WINDOW_SERVICE); TextView v=new TextView(this);v.setText("Y");v.setTextColor(-1);v.setTextSize(22);v.setGravity(17);v.setBackgroundColor(0xff7c3aed); WindowManager.LayoutParams p=new WindowManager.LayoutParams(130,130,Build.VERSION.SDK_INT>=26?WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY:WindowManager.LayoutParams.TYPE_PHONE,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,PixelFormat.TRANSLUCENT);p.gravity=Gravity.RIGHT|Gravity.CENTER_VERTICAL; bubble=v;v.setOnClickListener(w->{Intent a=getPackageManager().getLaunchIntentForPackage(getPackageName());if(a!=null){a.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);startActivity(a);}});wm.addView(v,p);}
 @Override public void onDestroy(){if(wm!=null&&bubble!=null)wm.removeView(bubble);super.onDestroy();}
}