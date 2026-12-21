package com.reja.yeasmin;
import android.accessibilityservice.AccessibilityService; import android.view.accessibility.AccessibilityEvent; import android.view.accessibility.AccessibilityNodeInfo; import android.content.SharedPreferences;
public class YeasminAccessibilityService extends AccessibilityService {
 @Override public void onAccessibilityEvent(AccessibilityEvent e){ if(e==null)return; AccessibilityNodeInfo n=getRootInActiveWindow(); if(n==null)return; StringBuilder b=new StringBuilder(); walk(n,b,0); getSharedPreferences("yeasmin_screen",0).edit().putString("visible_text",b.toString()).putLong("updated",System.currentTimeMillis()).apply(); n.recycle(); }
 private void walk(AccessibilityNodeInfo n,StringBuilder b,int depth){if(n==null||depth>20||b.length()>6000)return; CharSequence t=n.getText(); if(t!=null&&t.length()>0)b.append(t).append(" "); for(int i=0;i<n.getChildCount();i++)walk(n.getChild(i),b,depth+1);}
 @Override public void onInterrupt(){}
}