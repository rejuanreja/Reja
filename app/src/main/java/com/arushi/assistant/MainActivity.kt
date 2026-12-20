package com.arushi.assistant

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.Settings
import android.telephony.SmsManager
import android.util.Log
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private val handler = Handler(Looper.getMainLooper())
    private var pendingMic: PermissionRequest? = null
    private var pendingPerm: Pair<String, () -> Unit>? = null // callId, retry action
    private val msgTimes = mutableListOf<Long>()

    private val aliases = mapOf(
        "insta" to "instagram", "fb" to "facebook", "yt" to "youtube", "wa" to "whatsapp",
        "google maps" to "maps", "dialer" to "phone", "sms" to "messages", "gpay" to "google pay",
        "play store" to "play store", "playstore" to "play store"
    )

    private val nameGroups = listOf(
        listOf("mom", "mummy", "mother", "maa", "mama", "mamma", "mummi", "ammi"),
        listOf("dad", "papa", "father", "pappa", "abbu", "baba")
    )

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        instance = this
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        webView = WebView(this)
        setContentView(webView)

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView, request: WebResourceRequest
            ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)

            override fun onPageFinished(view: WebView, url: String?) {
                if (intent?.getBooleanExtra("wake", false) == true) {
                    intent.removeExtra("wake")
                    view.evaluateJavascript("window.__wake && window.__wake()", null)
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
                        PackageManager.PERMISSION_GRANTED
                    ) {
                        request.grant(request.resources)
                    } else {
                        pendingMic = request
                        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
                    }
                }
            }

            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                Log.d("ArushiJS", "${m.message()} (${m.sourceId()}:${m.lineNumber()})")
                return true
            }
        }

        webView.addJavascriptInterface(Bridge(), "AndroidBridge")
        webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")

        // First launch: ask for the basic permissions once.
        if (!Prefs.sp(this).getBoolean("asked", false)) {
            Prefs.sp(this).edit().putBoolean("asked", true).apply()
            handler.postDelayed({ requestAllPermissions("") }, 900)
        }
    }

    override fun onResume() {
        super.onResume()
        ArushiService.markForeground(true)
        A11yGuard.ensure(this)
        applyPrefs()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra("wake", false)) {
            intent.removeExtra("wake")
            wakeFromService()
        }
    }

    /** Called by the background service when the user says "Hey Arushi". */
    fun wakeFromService() {
        runOnUiThread { webView.evaluateJavascript("window.__wake && window.__wake()", null) }
    }

    /** Applies the keep-alive / wake word / bubble settings. */
    private fun applyPrefs() {
        val mic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (Prefs.keepAlive(this)) {
            if (mic) {
                try {
                    val i = Intent(this, ArushiService::class.java)
                    if (Build.VERSION.SDK_INT >= 26) startForegroundService(i) else startService(i)
                } catch (e: Exception) { Log.d("Arushi", "keep-alive start failed: ${e.message}") }
            }
        } else stopService(Intent(this, ArushiService::class.java))
        ArushiService.instance?.sync()
    }

    override fun onPause() {
        super.onPause()
        ArushiService.markForeground(false)
        webView.resumeTimers()
    }
    override fun onStop() { super.onStop(); webView.resumeTimers() }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, perms, results)
        val granted = results.isNotEmpty() && results[0] == PackageManager.PERMISSION_GRANTED
        when (code) {
            REQ_MIC -> {
                val req = pendingMic
                pendingMic = null
                if (granted) req?.grant(req.resources) else req?.deny()
            }
            REQ_ALL -> applyPrefs()
            REQ_CONTACTS, REQ_SMS -> {
                val p = pendingPerm
                pendingPerm = null
                if (p != null) {
                    if (granted) p.second()
                    else reply(p.first, false, "permission_denied", "The user denied the permission.")
                }
            }
        }
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        if (!Prefs.keepAlive(this)) stopService(Intent(this, ArushiService::class.java))
        webView.destroy()
        super.onDestroy()
    }

    // ---------------------------------------------------------------- bridge

    inner class Bridge {
        @JavascriptInterface
        fun isNative(): Boolean = true

        @JavascriptInterface
        fun call(callId: String, method: String, argsJson: String) {
            runOnUiThread {
                try {
                    val args = JSONObject(argsJson)
                    when (method) {
                        "openWhatsApp" -> openApp(callId, "whatsapp")
                        "openApp" -> openApp(callId, args.optString("appName"))
                        "openUrl" -> openUrl(callId, args.optString("url"))
                        "makeCall" -> dial(callId, args.optString("phoneNumber"), null)
                        "callContact" -> callContact(callId, args.optString("contactName"))
                        "sendSms" -> sendSms(callId, args)
                        "whatsappMessage" -> whatsappMessage(callId, args)
                        "playYoutube" -> playYoutube(callId, args.optString("query"))
                        "askAI" -> askAI(callId, args.optString("appName"), args.optString("prompt"))
                        "searchInApp" -> searchInApp(callId, args.optString("appName"), args.optString("query"))
                        "getPhoneStatus" -> phoneStatus(callId)
                        "setFlashlight" -> setFlashlight(callId, args.optBoolean("on", true))
                        "setWifi" -> setWifi(callId, args.optBoolean("on", true))
                        "setBluetooth" -> toggleViaSettings(callId, Intent(Settings.ACTION_BLUETOOTH_SETTINGS),
                            "Bluetooth", args.optBoolean("on", true))
                        "setVolume" -> setVolume(callId, args.optString("action"), args.optInt("percent", -1))
                        "readScreen" -> a11y(callId)?.let {
                            val t = it.readScreen()
                            if (t.isBlank()) reply(callId, false, "empty", "Nothing readable on the screen.")
                            else reply(callId, true, "ok", "Screen read.", JSONObject().put("screen", t))
                        }
                        "scroll" -> a11y(callId)?.let {
                            val ok = it.scroll(args.optString("direction").lowercase())
                            reply(callId, ok, if (ok) "done" else "failed",
                                if (ok) "Scrolled." else "Could not scroll. Direction must be up, down, left or right.")
                        }
                        "clickOnScreen" -> a11y(callId)?.let {
                            val ok = it.clickText(args.optString("text"))
                            reply(callId, ok, if (ok) "done" else "not_found",
                                if (ok) "Tapped it." else "Could not find a tappable item with that text.")
                        }
                        "typeText" -> a11y(callId)?.let {
                            val r = it.typeText(args.optString("text"))
                            val msg = when (r) {
                                "ok" -> "Typed the text."
                                "no_field" -> "No text field is open on the screen."
                                "password_blocked" -> "That is a password field. I never type into password fields."
                                else -> "Typing failed."
                            }
                            reply(callId, r == "ok", r, msg)
                        }
                        "pressKey" -> a11y(callId)?.let {
                            val ok = it.pressKey(args.optString("key").lowercase())
                            reply(callId, ok, if (ok) "done" else "failed",
                                if (ok) "Done." else "Key must be back, home, recents, notifications or enter.")
                        }
                        "requestAllPermissions" -> requestAllPermissions(callId)
                        "openAccessibilitySettings" -> {
                            launch(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                            reply(callId, true, "opened",
                                "Accessibility settings opened. The user must turn on Arushi there.")
                        }
                        "openOverlaySettings" -> {
                            launch(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
                            reply(callId, true, "opened", "Opened Display over other apps settings.")
                        }
                        "openBatterySettings" -> {
                            try {
                                launch(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                                    Uri.parse("package:$packageName")))
                            } catch (e: Exception) {
                                launch(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                            }
                            reply(callId, true, "opened", "Opened battery settings.")
                        }
                        "startBackground" -> startBackground(callId)
                        "stopBackground" -> {
                            if (!Prefs.keepAlive(this@MainActivity))
                                stopService(Intent(this@MainActivity, ArushiService::class.java))
                            reply(callId, true, "stopped", "Background mode stopped.")
                        }
                        "prepareSession" -> {
                            ArushiService.instance?.stopWake()
                            val d = if (Prefs.wake(this@MainActivity)) 700L else 30L
                            handler.postDelayed({ reply(callId, true, "ready", "") }, d)
                        }
                        "uiState" -> { ArushiService.markUi(args.optString("state")); reply(callId, true, "ok", "") }
                        "setPrefs" -> {
                            Prefs.sp(this@MainActivity).edit()
                                .putBoolean("keepAlive", args.optBoolean("keepAlive", true))
                                .putBoolean("wake", args.optBoolean("wake", true))
                                .putBoolean("overlay", args.optBoolean("overlay", true)).apply()
                            applyPrefs()
                            reply(callId, true, "ok", "Settings applied.")
                        }
                        "getStatus" -> reply(callId, true, "ok", "Status.", JSONObject()
                            .put("accessibility", ArushiAccessibilityService.instance != null)
                            .put("overlay", Settings.canDrawOverlays(this@MainActivity))
                            .put("mic", checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                            .put("contacts", checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED)
                            .put("sms", checkSelfPermission(Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED)
                            .put("secure", checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS") == PackageManager.PERMISSION_GRANTED))
                        "getNotifications" -> reply(callId, true, "ok", "Notifications.", JSONObject()
                            .put("access", NotifStore.enabled(this@MainActivity))
                            .put("items", NotifStore.list(this@MainActivity)))
                        "clearNotifications" -> {
                            NotifStore.clear(this@MainActivity)
                            reply(callId, true, "ok", "Cleared.")
                        }
                        "openNotifAccess" -> {
                            launch(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                            reply(callId, true, "opened",
                                "Opened notification access settings. The user must turn on Arushi there.")
                        }
                        "setSystemAlarm" -> setSystemAlarm(callId, args)
                        "setTimer" -> setTimer(callId, args)
                        "scheduleReminder" -> {
                            val id = Reminders.schedule(this@MainActivity, args.optLong("ts"),
                                args.optString("text"), args.optString("kind", "reminder"))
                            reply(callId, true, "scheduled", "Scheduled.", JSONObject().put("id", id))
                        }
                        "listReminders" -> reply(callId, true, "ok", "Reminders.",
                            JSONObject().put("items", Reminders.load(this@MainActivity)))
                        "cancelReminder" -> {
                            Reminders.cancel(this@MainActivity, args.optInt("id"))
                            reply(callId, true, "ok", "Cancelled.")
                        }
                        else -> reply(callId, false, "unsupported", "Unknown action: $method")
                    }
                } catch (e: Exception) {
                    reply(callId, false, "error", e.message ?: "Unexpected error")
                }
            }
        }
    }

    private fun reply(callId: String, success: Boolean, status: String, message: String,
                      extra: JSONObject? = null) {
        if (callId.isEmpty()) return
        val o = JSONObject().put("success", success).put("status", status).put("message", message)
        extra?.keys()?.forEach { o.put(it, extra.get(it)) }
        val js = "window.__nativeResult(${JSONObject.quote(callId)}, ${JSONObject.quote(o.toString())})"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    private fun a11y(callId: String): ArushiAccessibilityService? {
        val s = ArushiAccessibilityService.instance
        if (s == null) reply(callId, false, "accessibility_disabled",
            "Screen control is off. Ask the user to turn on Arushi in Android Accessibility settings, " +
                "and offer to open them with openAccessibilitySettings.")
        return s
    }

    /** Starts an activity. Uses the accessibility service context when available so it also works from the background. */
    private fun launch(i: Intent) {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val s = ArushiAccessibilityService.instance
        if (s != null) s.startActivity(i) else startActivity(i)
    }

    private fun withPermission(callId: String, perm: String, code: Int, block: () -> Unit) {
        if (checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) block()
        else { pendingPerm = Pair(callId, block); requestPermissions(arrayOf(perm), code) }
    }

    private fun requestAllPermissions(callId: String) {
        val list = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.READ_CONTACTS,
            Manifest.permission.SEND_SMS
        )
        if (Build.VERSION.SDK_INT >= 33) list.add(Manifest.permission.POST_NOTIFICATIONS)
        val missing = list.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) reply(callId, true, "all_granted", "All permissions are already granted.")
        else {
            requestPermissions(missing.toTypedArray(), REQ_ALL)
            reply(callId, true, "requested", "Permission prompts shown.")
        }
    }

    // --------------------------------------------------------------- actions

    private fun startBackground(callId: String) {
        try {
            if (Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIF)
            val i = Intent(this, ArushiService::class.java)
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(i) else startService(i)
            reply(callId, true, "started", "Background mode is on.")
        } catch (e: Exception) {
            reply(callId, false, "failed", "Background mode could not start: ${e.message}")
        }
    }

    private fun setSystemAlarm(callId: String, args: JSONObject) {
        try {
            val i = Intent(AlarmClock.ACTION_SET_ALARM)
                .putExtra(AlarmClock.EXTRA_HOUR, args.optInt("hour"))
                .putExtra(AlarmClock.EXTRA_MINUTES, args.optInt("minute"))
                .putExtra(AlarmClock.EXTRA_MESSAGE, args.optString("label", "Arushi"))
                .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            launch(i)
            reply(callId, true, "set", "Alarm set in the clock app.")
        } catch (e: Exception) {
            reply(callId, false, "failed", "The clock app could not set the alarm.")
        }
    }

    private fun setTimer(callId: String, args: JSONObject) {
        try {
            val i = Intent(AlarmClock.ACTION_SET_TIMER)
                .putExtra(AlarmClock.EXTRA_LENGTH, args.optInt("seconds", 60))
                .putExtra(AlarmClock.EXTRA_MESSAGE, args.optString("label", "Arushi"))
                .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            launch(i)
            reply(callId, true, "set", "Timer started.")
        } catch (e: Exception) {
            reply(callId, false, "failed", "The clock app could not start the timer.")
        }
    }

    private fun phoneStatus(callId: String) {
        val bi = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = bi?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = bi?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val st = bi?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL
        val pct = if (level >= 0 && scale > 0) level * 100 / scale else -1
        val am = getSystemService(AUDIO_SERVICE) as AudioManager
        val vmax = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val vol = if (vmax > 0) am.getStreamVolume(AudioManager.STREAM_MUSIC) * 100 / vmax else -1
        reply(callId, true, "ok", "Battery is $pct percent${if (charging) " and charging" else ""}.",
            JSONObject().put("battery", pct).put("charging", charging)
                .put("volume", vol).put("muted", am.isStreamMute(AudioManager.STREAM_MUSIC)))
    }

    private fun norm(s: String) = s.lowercase().filter { it.isLetterOrDigit() }

    private fun launcherApps(): List<Pair<String, String>> {
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return packageManager.queryIntentActivities(i, 0)
            .map { Pair(it.loadLabel(packageManager).toString(), it.activityInfo.packageName) }
            .filter { it.second != packageName }
            .distinctBy { it.second }
    }

    /** Opens ANY installed app that has a launcher icon, matched by its name. */
    private fun openApp(callId: String, rawName: String) {
        val q0 = rawName.trim().lowercase()
        val q = norm(aliases[q0] ?: q0)
        if (q.length < 2) { reply(callId, false, "invalid", "App name is missing."); return }
        val apps = launcherApps()
        val exact = apps.filter { norm(it.first) == q }
        val starts = apps.filter { norm(it.first).startsWith(q) }
        val contains = apps.filter { val n = norm(it.first); n.contains(q) || (n.length >= 4 && q.contains(n)) }
        val pick = when {
            exact.isNotEmpty() -> exact
            starts.isNotEmpty() -> starts
            else -> contains
        }
        when {
            pick.isEmpty() -> reply(callId, false, "not_installed", "No installed app matches '$rawName'.")
            pick.size > 1 -> reply(callId, false, "multiple_matches",
                "Several apps match. Ask the user which one.",
                JSONObject().put("matches", JSONArray(pick.map { it.first }.take(6))))
            else -> {
                val intent = packageManager.getLaunchIntentForPackage(pick[0].second)
                if (intent == null) reply(callId, false, "failed", "${pick[0].first} cannot be launched.")
                else {
                    try {
                        launch(intent)
                        handler.postDelayed({ reply(callId, true, "opened", "${pick[0].first} was opened.") }, 1200)
                    } catch (e: Exception) {
                        reply(callId, false, "failed", "Could not open ${pick[0].first}. If Arushi is in the background, " +
                            "turn on Display over other apps and screen control. (${e.message})")
                    }
                }
            }
        }
    }

    /** The single launcher app whose name matches, or null if none or several match. */
    private fun findApp(rawName: String): Pair<String, String>? {
        val q0 = rawName.trim().lowercase()
        val q = norm(aliases[q0] ?: q0)
        if (q.length < 2) return null
        val apps = launcherApps()
        val exact = apps.filter { norm(it.first) == q }
        val starts = apps.filter { norm(it.first).startsWith(q) }
        val contains = apps.filter { norm(it.first).contains(q) }
        val pick = when {
            exact.isNotEmpty() -> exact
            starts.isNotEmpty() -> starts
            else -> contains
        }
        return if (pick.size == 1) pick[0] else null
    }

    /**
     * Opens an AI chat app (ChatGPT, Claude, Gemini...), types the prompt, taps Send,
     * waits until the answer stops changing, then returns the screen text.
     */
    private fun askAI(callId: String, appName: String, prompt: String) {
        val p = prompt.trim()
        if (p.length < 2 || p.length > 3000) {
            reply(callId, false, "invalid", "The prompt is missing or too long."); return
        }
        val s = a11y(callId) ?: return
        val app = findApp(appName)
        if (app == null) {
            reply(callId, false, "not_found", "I could not find exactly one installed app named '$appName'."); return
        }
        val intent = packageManager.getLaunchIntentForPackage(app.second)
        if (intent == null) { reply(callId, false, "failed", "${app.first} cannot be launched."); return }
        try { launch(intent) } catch (e: Exception) {
            reply(callId, false, "failed", "Could not open ${app.first}: ${e.message}"); return
        }

        var typeTries = 0
        var sendTries = 0
        var polls = 0
        var stable = 0
        var lastText = ""

        val poll = object : Runnable {
            override fun run() {
                polls++
                val text = s.readScreen()
                val generating = s.hasLabel(listOf("stop", "stop generating", "stop streaming", "stop response", "stop responding"))
                if (text == lastText && !generating) stable++ else stable = 0
                lastText = text
                if (stable >= 3 || polls >= 40) {
                    reply(callId, true, "answered",
                        "Prompt sent to ${app.first}. The reply is somewhere in the screen text. Ignore buttons and menus.",
                        JSONObject().put("screen", text.take(4500)).put("app", app.first))
                } else handler.postDelayed(this, 2000)
            }
        }
        val send = object : Runnable {
            override fun run() {
                sendTries++
                if (s.tapSendButton()) handler.postDelayed(poll, 3000)
                else if (sendTries >= 6) reply(callId, false, "typed_not_sent",
                    "Typed the prompt in ${app.first} but could not find the Send button. Tell the user to press Send.")
                else handler.postDelayed(this, 800)
            }
        }
        val type = object : Runnable {
            override fun run() {
                typeTries++
                val r = s.typeIntoInput(p)
                if (r == "ok") handler.postDelayed(send, 900)
                else if (r == "password_blocked") reply(callId, false, "blocked", "That field is a password field.")
                else if (typeTries >= 8) reply(callId, false, "no_field",
                    "Could not find the message box in ${app.first}. It may need a login or show a welcome screen.")
                else handler.postDelayed(this, 1000)
            }
        }
        handler.postDelayed(type, 3500)
    }

    /** Opens any app, finds its search, types the query, submits, and returns the results screen text. */
    private fun searchInApp(callId: String, appName: String, query: String) {
        val q = query.trim()
        if (q.length < 1 || q.length > 200) { reply(callId, false, "invalid", "Search text is missing."); return }
        val s = a11y(callId) ?: return
        val app = findApp(appName)
        if (app == null) {
            reply(callId, false, "not_found", "I could not find exactly one installed app named '$appName'."); return
        }
        val intent = packageManager.getLaunchIntentForPackage(app.second)
        if (intent == null) { reply(callId, false, "failed", "${app.first} cannot be launched."); return }
        try { launch(intent) } catch (e: Exception) {
            reply(callId, false, "failed", "Could not open ${app.first}: ${e.message}"); return
        }

        var prepTries = 0
        var typeTries = 0
        var submitted = false

        val finish = Runnable {
            reply(callId, submitted, if (submitted) "searched" else "typed_not_submitted",
                if (submitted) "Searched '$q' in ${app.first}. The results are in the screen text."
                else "Typed '$q' in ${app.first} but could not press search. Tell the user to press the search key.",
                JSONObject().put("screen", s.readScreen().take(4500)).put("app", app.first))
        }
        val submit = Runnable {
            submitted = s.submitSearch()
            handler.postDelayed(finish, 3200)
        }
        val type = object : Runnable {
            override fun run() {
                typeTries++
                val r = s.typeIntoInput(q)
                if (r == "ok") handler.postDelayed(submit, 900)
                else if (r == "password_blocked") reply(callId, false, "blocked", "That field is a password field.")
                else if (typeTries >= 4) reply(callId, false, "no_field", "Could not type into the search box of ${app.first}.")
                else handler.postDelayed(this, 800)
            }
        }
        val prepare = object : Runnable {
            override fun run() {
                prepTries++
                if (s.hasEditable()) handler.postDelayed(type, 300)
                else if (prepTries > 7) reply(callId, false, "no_search",
                    "Could not find a search box in ${app.first}. It may need a login or show a welcome screen.")
                else { s.tapSearchEntry(); handler.postDelayed(this, 1200) }
            }
        }
        handler.postDelayed(prepare, 3500)
    }

    private fun openUrl(callId: String, raw: String) {
        val uri = try { Uri.parse(raw.trim()) } catch (e: Exception) { null }
        val scheme = uri?.scheme?.lowercase()
        if (uri == null || (scheme != "https" && scheme != "http") || uri.host.isNullOrEmpty()) {
            reply(callId, false, "invalid_url", "Only valid http/https URLs can be opened.")
            return
        }
        try {
            launch(Intent(Intent.ACTION_VIEW, uri))
            reply(callId, true, "opened", "The website was opened.")
        } catch (e: Exception) {
            reply(callId, false, "failed", "No app could open this link.")
        }
    }

    private fun cleanNumber(raw: String): String? {
        val clean = raw.filter { it.isDigit() || it == '+' }
        val digits = clean.count { it.isDigit() }
        return if (digits in 5..15) clean else null
    }

    private fun dial(callId: String, number: String, who: String?) {
        val clean = cleanNumber(number)
        if (clean == null) {
            reply(callId, false, "invalid_number", "That phone number does not look valid.")
            return
        }
        try {
            launch(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$clean")))
            reply(callId, true, "dialer_opened",
                "The dialer was opened with ${who ?: "the number"}. The user must press the call button.")
        } catch (e: Exception) {
            reply(callId, false, "failed", "The dialer could not be opened.")
        }
    }

    private fun findContacts(name: String): List<Pair<String, String>> {
        val lower = name.lowercase()
        val terms = nameGroups.firstOrNull { lower in it } ?: listOf(name)
        val found = LinkedHashMap<String, Pair<String, String>>()
        for (t in terms) {
            contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(
                    ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER
                ),
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?",
                arrayOf("%$t%"), null
            )?.use { c ->
                while (c.moveToNext()) {
                    val id = c.getString(0) ?: continue
                    if (!found.containsKey(id)) found[id] = Pair(c.getString(1) ?: "", c.getString(2) ?: "")
                }
            }
        }
        return found.values.toList()
    }

    private fun pickContact(list: List<Pair<String, String>>, name: String): Pair<String, String>? {
        if (list.size == 1) return list.first()
        val exact = list.filter { it.first.equals(name, ignoreCase = true) }
        return if (exact.size == 1) exact.first() else null
    }

    private fun callContact(callId: String, rawName: String) {
        val name = rawName.trim()
        if (name.length < 2 || name.length > 60) {
            reply(callId, false, "invalid_name", "Contact name is missing or invalid."); return
        }
        resolveRecipient(callId, name) { display, number -> dial(callId, number, display) }
    }

    /** Turns a name or number into (display, number). Asks the user when ambiguous. */
    private fun resolveRecipient(callId: String, recipient: String, onOk: (String, String) -> Unit) {
        val looksLikeNumber = recipient.all { it.isDigit() || it in "+ -()" }
        if (looksLikeNumber) {
            if (recipient.count { it.isDigit() } !in 5..15) {
                reply(callId, false, "invalid_number", "That phone number does not look valid.")
            } else onOk(recipient, recipient)
            return
        }
        withPermission(callId, Manifest.permission.READ_CONTACTS, REQ_CONTACTS) {
            val list = findContacts(recipient)
            val chosen = pickContact(list, recipient)
            when {
                list.isEmpty() -> reply(callId, false, "not_found", "No contact named '$recipient' was found.")
                chosen == null -> reply(callId, false, "multiple_matches",
                    "Several contacts match. Ask the user which one.",
                    JSONObject().put("matches", JSONArray(list.map { it.first }.distinct())))
                else -> onOk(chosen.first, chosen.second)
            }
        }
    }

    private fun rateOk(): Boolean {
        val now = System.currentTimeMillis()
        msgTimes.removeAll { now - it > 60_000 }
        return msgTimes.size < 3
    }

    private fun needsConfirmation(callId: String, display: String, message: String) {
        reply(callId, false, "needs_confirmation",
            "Not sent yet. Read the recipient and the message back to the user. " +
                "Only if the user clearly says yes, call the tool again with confirmed=true.",
            JSONObject().put("to", display).put("message", message))
    }

    private fun sendSms(callId: String, args: JSONObject) {
        val recipient = args.optString("recipient").trim()
        val message = args.optString("message").trim()
        val confirmed = args.optBoolean("confirmed", false)
        if (recipient.isEmpty() || message.isEmpty() || message.length > 500) {
            reply(callId, false, "invalid", "Recipient and a message (max 500 characters) are required."); return
        }
        resolveRecipient(callId, recipient) { display, raw ->
            val number = cleanNumber(raw)
            when {
                number == null -> reply(callId, false, "invalid_number", "That number is not valid.")
                !confirmed -> needsConfirmation(callId, display, message)
                !rateOk() -> reply(callId, false, "rate_limited", "Too many messages in one minute. Wait a bit.")
                else -> withPermission(callId, Manifest.permission.SEND_SMS, REQ_SMS) {
                    try {
                        val sm = if (Build.VERSION.SDK_INT >= 31) getSystemService(SmsManager::class.java)
                                 else @Suppress("DEPRECATION") SmsManager.getDefault()
                        val parts = sm.divideMessage(message)
                        if (parts.size > 1) sm.sendMultipartTextMessage(number, null, parts, null, null)
                        else sm.sendTextMessage(number, null, message, null, null)
                        msgTimes.add(System.currentTimeMillis())
                        reply(callId, true, "submitted",
                            "The SMS to $display was handed to the phone for sending. Delivery is not confirmed.")
                    } catch (e: Exception) {
                        reply(callId, false, "failed", "SMS could not be sent: ${e.message}")
                    }
                }
            }
        }
    }

    /** Full international digits for WhatsApp. Adds the default country code to 10-digit numbers. */
    private fun waNumber(raw: String, cc: String): String? {
        val d = raw.filter { it.isDigit() || it == '+' }
        val digits = d.filter { it.isDigit() }
        val ccDigits = cc.filter { it.isDigit() }.ifEmpty { "91" }
        return when {
            d.startsWith("+") && digits.length in 8..15 -> digits
            digits.startsWith("00") && digits.length in 10..17 -> digits.drop(2)
            digits.length == 10 -> ccDigits + digits
            digits.length == 11 && digits.startsWith("0") -> ccDigits + digits.drop(1)
            digits.length in 11..15 -> digits
            else -> null
        }
    }

    /** Opens the WhatsApp chat with the message typed, then taps Send (needs screen control). */
    private fun whatsappMessage(callId: String, args: JSONObject) {
        val recipient = args.optString("recipient").trim()
        val message = args.optString("message").trim()
        val confirmed = args.optBoolean("confirmed", false)
        val cc = args.optString("_cc", "+91")
        if (recipient.isEmpty() || message.isEmpty() || message.length > 1000) {
            reply(callId, false, "invalid", "Recipient and a message (max 1000 characters) are required."); return
        }
        resolveRecipient(callId, recipient) { display, raw ->
            val number = waNumber(raw, cc)
            val pkg = listOf("com.whatsapp", "com.whatsapp.w4b")
                .firstOrNull { packageManager.getLaunchIntentForPackage(it) != null }
            when {
                number == null -> reply(callId, false, "invalid_number", "That number is not valid for WhatsApp.")
                !confirmed -> needsConfirmation(callId, display, message)
                pkg == null -> reply(callId, false, "not_installed", "WhatsApp is not installed.")
                !rateOk() -> reply(callId, false, "rate_limited", "Too many messages in one minute. Wait a bit.")
                else -> {
                    msgTimes.add(System.currentTimeMillis())
                    try {
                        launch(Intent(Intent.ACTION_VIEW,
                            Uri.parse("whatsapp://send?phone=$number&text=${Uri.encode(message)}")).setPackage(pkg))
                    } catch (e: Exception) {
                        reply(callId, false, "failed", "Could not open WhatsApp: ${e.message}"); return@resolveRecipient
                    }
                    var attempts = 0
                    val tick = object : Runnable {
                        override fun run() {
                            attempts++
                            val s = ArushiAccessibilityService.instance
                            if (s == null) {
                                reply(callId, false, "opened_not_sent",
                                    "WhatsApp chat opened with the message typed, but screen control is off so Send was not tapped. " +
                                        "Tell the user to press Send or enable screen control.")
                            } else if (s.tapWhatsAppSend()) {
                                reply(callId, true, "send_tapped",
                                    "Tapped Send in the WhatsApp chat with $display. Delivery is not confirmed.")
                            } else if (attempts >= 8) {
                                reply(callId, false, "opened_not_sent",
                                    "WhatsApp chat opened with the message typed, but the Send button was not found. " +
                                        "Tell the user to press Send.")
                            } else handler.postDelayed(this, 800)
                        }
                    }
                    handler.postDelayed(tick, 2200)
                }
            }
        }
    }

    /** Finds the first real video for the search and opens it in the YouTube app so it plays. */
    private fun playYoutube(callId: String, query: String) {
        val q = query.trim()
        if (q.length < 2 || q.length > 120) { reply(callId, false, "invalid", "Search text is missing."); return }
        Thread {
            var videoId: String? = null
            var title: String? = null
            try {
                val url = URL("https://www.youtube.com/results?search_query=" +
                    URLEncoder.encode(q, "UTF-8") + "&sp=EgIQAQ%3D%3D")
                val c = url.openConnection() as HttpURLConnection
                c.connectTimeout = 8000; c.readTimeout = 8000
                c.setRequestProperty("User-Agent",
                    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36")
                c.setRequestProperty("Accept-Language", "en-US,en;q=0.9")
                c.setRequestProperty("Cookie", "CONSENT=YES+1; SOCS=CAI")
                val body = c.inputStream.bufferedReader().use { it.readText() }
                val m = Regex(""""videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"""").find(body)
                if (m != null) {
                    videoId = m.groupValues[1]
                    val tail = body.substring(m.range.last, minOf(body.length, m.range.last + 3000))
                    title = Regex(""""title":\{"runs":\[\{"text":"(.*?)"\}""").find(tail)?.groupValues?.get(1)
                        ?.replace("\\u0026", "&")?.replace("\\\"", "\"")
                }
            } catch (e: Exception) {
                Log.d("Arushi", "YouTube lookup failed: ${e.message}")
            }
            runOnUiThread {
                try {
                    val yt = packageManager.getLaunchIntentForPackage("com.google.android.youtube") != null
                    val target = if (videoId != null) "https://www.youtube.com/watch?v=$videoId"
                                 else "https://www.youtube.com/results?search_query=" + URLEncoder.encode(q, "UTF-8")
                    val i = Intent(Intent.ACTION_VIEW, Uri.parse(target))
                    if (yt) i.setPackage("com.google.android.youtube")
                    launch(i)
                    if (videoId != null)
                        reply(callId, true, "playing", "Opened the video in YouTube: ${title ?: q}. It should start playing.",
                            JSONObject().put("title", title ?: q))
                    else
                        reply(callId, false, "search_opened",
                            "Could not pick a video automatically, so the YouTube search results were opened instead.")
                } catch (e: Exception) {
                    reply(callId, false, "failed", "Could not open YouTube: ${e.message}")
                }
            }
        }.start()
    }

    private fun setFlashlight(callId: String, on: Boolean) {
        try {
            val cm = getSystemService(CAMERA_SERVICE) as CameraManager
            val id = cm.cameraIdList.firstOrNull {
                val c = cm.getCameraCharacteristics(it)
                c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true &&
                    c.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
            }
            if (id == null) { reply(callId, false, "no_flash", "This phone has no flashlight."); return }
            cm.setTorchMode(id, on)
            reply(callId, true, if (on) "on" else "off", "Flashlight turned ${if (on) "on" else "off"}.")
        } catch (e: Exception) {
            reply(callId, false, "failed", "Flashlight failed: ${e.message}")
        }
    }

    private fun setVolume(callId: String, action: String, percent: Int) {
        val am = getSystemService(AUDIO_SERVICE) as AudioManager
        val st = AudioManager.STREAM_MUSIC
        val max = am.getStreamMaxVolume(st)
        when (action.lowercase()) {
            "up" -> am.adjustStreamVolume(st, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
            "down" -> am.adjustStreamVolume(st, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
            "mute" -> am.adjustStreamVolume(st, AudioManager.ADJUST_MUTE, AudioManager.FLAG_SHOW_UI)
            "unmute" -> am.adjustStreamVolume(st, AudioManager.ADJUST_UNMUTE, AudioManager.FLAG_SHOW_UI)
            "max" -> am.setStreamVolume(st, max, AudioManager.FLAG_SHOW_UI)
            "set" -> {
                if (percent !in 0..100) { reply(callId, false, "invalid", "Percent must be 0 to 100."); return }
                am.setStreamVolume(st, (max * percent / 100.0).toInt(), AudioManager.FLAG_SHOW_UI)
            }
            else -> { reply(callId, false, "invalid", "Action must be up, down, mute, unmute, max or set."); return }
        }
        val now = am.getStreamVolume(st) * 100 / max
        reply(callId, true, "done", "Media volume is now about $now percent.")
    }

    @Suppress("DEPRECATION")
    private fun setWifi(callId: String, on: Boolean) {
        if (Build.VERSION.SDK_INT < 29) {
            try {
                val wm = applicationContext.getSystemService(WIFI_SERVICE) as WifiManager
                wm.isWifiEnabled = on
                reply(callId, true, "done", "Wi-Fi turned ${if (on) "on" else "off"}.")
            } catch (e: Exception) { reply(callId, false, "failed", "Wi-Fi failed: ${e.message}") }
            return
        }
        val action = if (Build.VERSION.SDK_INT >= 30) Settings.Panel.ACTION_WIFI
                     else Settings.Panel.ACTION_INTERNET_CONNECTIVITY
        toggleViaSettings(callId, Intent(action), "Wi-Fi", on)
    }

    /** Opens a system settings screen and flips its main switch using screen control. */
    private fun toggleViaSettings(callId: String, intent: Intent, label: String, want: Boolean) {
        val s = a11y(callId) ?: return
        try { launch(intent) } catch (e: Exception) {
            reply(callId, false, "failed", "Could not open $label settings: ${e.message}"); return
        }
        val word = if (want) "on" else "off"
        var attempts = 0
        val tick = object : Runnable {
            override fun run() {
                attempts++
                val st = s.switchState()
                if (st == null) {
                    if (attempts >= 7) {
                        reply(callId, false, "no_switch",
                            "Could not find the $label switch. The settings screen is open, tell the user to flip it.")
                    } else handler.postDelayed(this, 700)
                } else if (st == want) {
                    reply(callId, true, "already", "$label is already $word.")
                    handler.postDelayed({ s.pressKey("back") }, 500)
                } else {
                    s.clickFirstSwitch()
                    handler.postDelayed({
                        val ok = s.switchState() == want
                        reply(callId, ok, if (ok) "done" else "unverified",
                            if (ok) "$label turned $word."
                            else "Tapped the $label switch but could not confirm it changed.")
                        s.pressKey("back")
                    }, 900)
                }
            }
        }
        handler.postDelayed(tick, 1300)
    }

    companion object {
        @Volatile var instance: MainActivity? = null
        private const val REQ_MIC = 1
        private const val REQ_CONTACTS = 2
        private const val REQ_SMS = 3
        private const val REQ_NOTIF = 4
        private const val REQ_ALL = 5
    }
}
