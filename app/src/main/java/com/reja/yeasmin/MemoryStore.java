package com.reja.yeasmin;
import android.content.Context; import android.content.SharedPreferences;
public class MemoryStore {
 private final SharedPreferences p;
 public MemoryStore(Context c){p=c.getSharedPreferences("yeasmin_memory",0);}
 public void add(String role,String text){String old=p.getString("history",""); String line=role+": "+text.replace("\n"," ")+"\n"; String all=old+line; String[] a=all.split("\n"); StringBuilder b=new StringBuilder(); for(int i=Math.max(0,a.length-81);i<a.length;i++) if(!a[i].isEmpty()) b.append(a[i]).append("\n"); p.edit().putString("history",b.toString()).apply();}
 public String get(){return p.getString("history","");} public void clear(){p.edit().clear().apply();}
}