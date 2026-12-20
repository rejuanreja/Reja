package com.arushi.assistant

import android.app.Notification
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/** Keeps the latest notifications (missed calls, messages ...) so Arushi can show and read them. */
object NotifStore {
    private const val KEY = "list"
    private fun sp(c: Context) = c.getSharedPreferences("arushi_notifs", Context.MODE_PRIVATE)

    @Synchronized
    fun list(c: Context): JSONArray = try {
        JSONArray(sp(c).getString(KEY, "[]"))
    } catch (e: Exception) {
        JSONArray()
    }

    @Synchronized
    fun add(c: Context, o: JSONObject) {
        val old = list(c)
        val out = JSONArray()
        out.put(o)
        var i = 0
        while (i < old.length() && out.length() < 50) {
            val x = old.getJSONObject(i)
            val same = x.optString("pkg") == o.optString("pkg") &&
                x.optString("title") == o.optString("title") &&
                x.optString("text") == o.optString("text")
            if (!same) out.put(x)
            i++
        }
        sp(c).edit().putString(KEY, out.toString()).apply()
    }

    @Synchronized
    fun clear(c: Context) {
        sp(c).edit().putString(KEY, "[]").apply()
    }

    fun enabled(c: Context): Boolean {
        val s = Settings.Secure.getString(c.contentResolver, "enabled_notification_listeners") ?: ""
        return s.contains(c.packageName)
    }
}

class ArushiNotifService : NotificationListenerService() {

    override fun onListenerConnected() {
        try {
            val act = activeNotifications
            if (act != null) for (s in act) handle(s)
        } catch (e: Exception) {
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn != null) handle(sbn)
    }

    private fun handle(sbn: StatusBarNotification) {
        try {
            if (sbn.packageName == packageName) return
            if (sbn.packageName == "android" || sbn.packageName == "com.android.systemui") return
            if (sbn.isOngoing) return
            val n = sbn.notification ?: return
            if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
            val ex = n.extras
            val title = ex.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
            val text = (ex.getCharSequence(Notification.EXTRA_BIG_TEXT)
                ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: ""
            if (title.isBlank() && text.isBlank()) return
            val label = try {
                packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
            } catch (e: Exception) {
                sbn.packageName
            }
            val cat = n.category ?: ""
            val low = (title + " " + text).lowercase()
            val kind = when {
                cat == "missed_call" || low.contains("missed call") -> "call"
                cat == "call" -> "call"
                cat == "msg" -> "message"
                else -> "other"
            }
            NotifStore.add(
                this,
                JSONObject().put("pkg", sbn.packageName).put("app", label).put("title", title)
                    .put("text", text).put("ts", sbn.postTime).put("kind", kind)
            )
        } catch (e: Exception) {
        }
    }
}
