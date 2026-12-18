package com.arushi.assistant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import android.util.Log

/**
 * Keeps Arushi alive in the background: foreground notification, "Hey Arushi" listening,
 * the floating bubble, and auto-repair of screen control.
 */
class ArushiService : Service() {
    private var wakeLock: PowerManager.WakeLock? = null
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var overlay: Overlay
    private lateinit var wake: WakeWord

    private val guard = object : Runnable {
        override fun run() {
            A11yGuard.ensure(this@ArushiService)
            handler.postDelayed(this, 30_000)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        overlay = Overlay(this)
        wake = WakeWord(this) { handleWake() }
        instance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            wake.stop(); overlay.hide()
            stopForeground(true); stopSelf()
            return START_NOT_STICKY
        }

        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(
                NotificationChannel("arushi", "Arushi is awake", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val quit = PendingIntent.getService(
            this, 1, Intent(this, ArushiService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE
        )
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "arushi") else Notification.Builder(this)
        @Suppress("DEPRECATION")
        val n = b.setContentTitle("Arushi is awake")
            .setContentText("Say “Hey Arushi” or tap the bubble.")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(open).setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Quit", quit)
            .build()

        try {
            if (Build.VERSION.SDK_INT >= 30)
                startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            else startForeground(1, n)
        } catch (e: Exception) {
            Log.d("Arushi", "startForeground failed: ${e.message}")
            stopSelf()
            return START_NOT_STICKY
        }

        if (wakeLock == null) {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Arushi:voice").apply { acquire() }
        }
        handler.removeCallbacks(guard)
        handler.post(guard)
        sync()
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        wake.stop(); overlay.hide()
        wakeLock?.let { if (it.isHeld) it.release() }
        instance = null
        super.onDestroy()
    }

    fun stopWake() { wake.stop() }

    /** Decides what runs: "Hey Arushi" listening and the floating bubble. Safe to call often. */
    fun sync() {
        handler.post {
            val sessionActive = uiState == "connecting" || uiState == "listening" || uiState == "speaking"
            val micOk = checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            if (Prefs.wake(this) && micOk && !sessionActive) wake.start() else wake.stop()

            if (Prefs.overlay(this) && Settings.canDrawOverlays(this) && !foreground) {
                overlay.show()
                overlay.setState(when (uiState) {
                    "connecting", "listening", "speaking", "error" -> uiState
                    else -> "sleep"
                })
            } else overlay.hide()
        }
    }

    private fun handleWake() {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                (getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
                    .vibrate(VibrationEffect.createOneShot(45, VibrationEffect.DEFAULT_AMPLITUDE))
            }
        } catch (e: Exception) {}
        val a = MainActivity.instance
        if (a != null) a.wakeFromService()
        else {
            val i = Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("wake", true)
            val ctx: Context = ArushiAccessibilityService.instance ?: this
            try { ctx.startActivity(i) } catch (e: Exception) { Log.d("Arushi", "wake launch: ${e.message}") }
        }
    }

    companion object {
        const val ACTION_STOP = "com.arushi.assistant.STOP"
        @Volatile var instance: ArushiService? = null
        @Volatile var foreground = false
        @Volatile var uiState = "idle"

        fun markUi(s: String) { uiState = s; instance?.sync() }
        fun markForeground(b: Boolean) { foreground = b; instance?.sync() }
    }
}
