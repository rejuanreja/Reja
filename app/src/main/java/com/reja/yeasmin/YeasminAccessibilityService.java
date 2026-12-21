package com.reja.yeasmin;
import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.content.SharedPreferences;
public class YeasminAccessibilityService extends AccessibilityService {
    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if(event==null||event.getPackageName()==null)return;
        AccessibilityNodeInfo root=getRootInActiveWindow(); if(root==null)return;
        StringBuilder text=new StringBuilder(); collect(root,text,0);
        getSharedPreferences("screen_preview",MODE_PRIVATE).edit()
            .putString("latest_visible_text",text.toString()).apply();
        root.recycle();
    }
    private void collect(AccessibilityNodeInfo node,StringBuilder out,int depth){
        if(node==null||depth>12||out.length()>4000)return;
        CharSequence t=node.getText(),d=node.getContentDescription();
        if(t!=null&&t.length()>0)out.append(t).append('\n');
        if(d!=null&&d.length()>0)out.append(d).append('\n');
        for(int i=0;i<node.getChildCount();i++)collect(node.getChild(i),out,depth+1);
    }
    @Override public void onInterrupt(){}
}
