package com.arushi.assistant

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Settings

object Prefs {
    fun sp(c: Context) = c.getSharedPreferences("arushi", Context.MODE_PRIVATE)
    fun keepAlive(c: Context) = sp(c).getBoolean("keepAlive", true)
    fun wake(c: Context) = sp(c).getBoolean("wake", false)
    fun overlay(c: Context) = sp(c).getBoolean("overlay", true)
}

/**
 * Re-enables Arushi's own accessibility service if Android switched it off.
 * Works only after a one-time grant:  adb shell pm grant com.arushi.assistant android.permission.WRITE_SECURE_SETTINGS
 */
object A11yGuard {
    fun ensure(c: Context) {
        if (ArushiAccessibilityService.instance != null) return
        if (c.checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS") != PackageManager.PERMISSION_GRANTED) return
        try {
            val cn = ComponentName(c, ArushiAccessibilityService::class.java).flattenToString()
            val cur = Settings.Secure.getString(c.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
            if (!cur.split(":").contains(cn)) {
                Settings.Secure.putString(c.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
                    if (cur.isEmpty()) cn else "$cur:$cn")
            }
            Settings.Secure.putInt(c.contentResolver, Settings.Secure.ACCESSIBILITY_ENABLED, 1)
        } catch (e: Exception) {}
    }
}
