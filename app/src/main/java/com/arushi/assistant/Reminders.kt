package com.arushi.assistant

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import org.json.JSONArray
import org.json.JSONObject

/**
 * Arushi's own exact reminders / alarms (used for anything the clock app cannot do,
 * e.g. "kal shokal 7 tay" when that is more than 24 hours away, or a reminder with a message).
 */
object Reminders {
    const val ACTION_FIRE = "com.arushi.assistant.REMINDER_FIRE"
    const val ACTION_STOP = "com.arushi.assistant.REMINDER_STOP"
    private const val CH_REM = "arushi_reminders"
    private const val CH_ALARM = "arushi_alarms"

    private fun sp(c: Context) = c.getSharedPreferences("arushi_rem", Context.MODE_PRIVATE)

    @Synchronized
    fun load(c: Context): JSONArray = try {
        JSONArray(sp(c).getString("list", "[]"))
    } catch (e: Exception) {
        JSONArray()
    }

    @Synchronized
    private fun save(c: Context, a: JSONArray) {
        sp(c).edit().putString("list", a.toString()).apply()
    }

    fun schedule(c: Context, ts: Long, text: String, kind: String): Int {
        val id = (System.currentTimeMillis() % 1000000000L).toInt()
        val a = load(c)
        a.put(JSONObject().put("id", id).put("ts", ts).put("text", text).put("kind", kind))
        save(c, a)
        arm(c, id, ts, text, kind)
        return id
    }

    private fun intentFor(c: Context, id: Int, text: String, kind: String): Intent =
        Intent(c, ReminderReceiver::class.java).setAction(ACTION_FIRE)
            .putExtra("id", id).putExtra("text", text).putExtra("kind", kind)

    private fun arm(c: Context, id: Int, ts: Long, text: String, kind: String) {
        val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(
            c, id, intentFor(c, id, text, kind), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val show = PendingIntent.getActivity(
            c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        // setAlarmClock is exact and needs no special permission.
        am.setAlarmClock(AlarmManager.AlarmClockInfo(ts, show), pi)
    }

    fun rearm(c: Context) {
        val a = load(c)
        val keep = JSONArray()
        val now = System.currentTimeMillis()
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            if (o.optLong("ts") > now) {
                keep.put(o)
                arm(c, o.optInt("id"), o.optLong("ts"), o.optString("text"), o.optString("kind"))
            }
        }
        save(c, keep)
    }

    fun cancel(c: Context, id: Int) {
        val am = c.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(
            c, id, intentFor(c, id, "", ""), PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pi != null) {
            am.cancel(pi)
            pi.cancel()
        }
        remove(c, id)
    }

    @Synchronized
    private fun remove(c: Context, id: Int) {
        val a = load(c)
        val out = JSONArray()
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            if (o.optInt("id") != id) out.put(o)
        }
        save(c, out)
    }

    fun fire(c: Context, id: Int, text: String, kind: String) {
        remove(c, id)
        val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val alarm = kind == "alarm"
        val ch = if (alarm) CH_ALARM else CH_REM
        val attrs = AudioAttributes.Builder()
            .setUsage(if (alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val uri = RingtoneManager.getDefaultUri(
            if (alarm) RingtoneManager.TYPE_ALARM else RingtoneManager.TYPE_NOTIFICATION
        )
        val chan = NotificationChannel(
            ch, if (alarm) "Arushi alarms" else "Arushi reminders", NotificationManager.IMPORTANCE_HIGH
        )
        chan.setSound(uri, attrs)
        chan.enableVibration(true)
        chan.vibrationPattern = longArrayOf(0, 600, 300, 600)
        nm.createNotificationChannel(chan)

        val open = PendingIntent.getActivity(
            c, id, Intent(c, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stop = PendingIntent.getBroadcast(
            c, id + 1, Intent(c, ReminderReceiver::class.java).setAction(ACTION_STOP).putExtra("nid", id),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val b = Notification.Builder(c, ch)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(if (alarm) "Alarm" else "Reminder")
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(if (alarm) Notification.CATEGORY_ALARM else Notification.CATEGORY_REMINDER)
            .addAction(Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stop).build())
        if (alarm) b.setTimeoutAfter(120000L)
        val n = b.build()
        if (alarm) n.flags = n.flags or Notification.FLAG_INSISTENT
        nm.notify(id, n)
    }
}

class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        when (i.action) {
            Reminders.ACTION_FIRE -> Reminders.fire(
                c, i.getIntExtra("id", 0), i.getStringExtra("text") ?: "", i.getStringExtra("kind") ?: "reminder"
            )
            Reminders.ACTION_STOP ->
                (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(i.getIntExtra("nid", 0))
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> Reminders.rearm(c)
        }
    }
}
