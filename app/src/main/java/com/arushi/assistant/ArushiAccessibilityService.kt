package com.arushi.assistant

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.os.Build
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/** Lets Arushi see the screen and act on it. Only runs after the user enables it in Android Settings. */
class ArushiAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile var instance: ArushiAccessibilityService? = null
        private const val MAX_LINES = 150
        private const val MAX_CHARS = 4000
    }

    override fun onServiceConnected() { instance = this }
    override fun onUnbind(intent: Intent?): Boolean { instance = null; return super.onUnbind(intent) }
    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    /** Text description of what is on screen. Password fields are never read. */
    fun readScreen(): String {
        val root = rootInActiveWindow ?: return ""
        val sb = StringBuilder()
        sb.append("App: ").append(root.packageName ?: "unknown").append('\n')
        var lines = 0
        fun walk(n: AccessibilityNodeInfo?, depth: Int) {
            if (n == null || lines >= MAX_LINES || sb.length >= MAX_CHARS || depth > 30) return
            if (n.isVisibleToUser && !n.isPassword) {
                val t = (n.text ?: n.contentDescription)?.toString()?.trim()
                if (!t.isNullOrEmpty()) {
                    val tags = buildList {
                        if (n.isEditable) add("input")
                        else if (n.isClickable) add("tap")
                        if (n.isScrollable) add("scrollable")
                    }
                    sb.append("- ").append(t.take(160))
                    if (tags.isNotEmpty()) sb.append(" [").append(tags.joinToString(",")).append(']')
                    sb.append('\n'); lines++
                } else if (n.isEditable) {
                    sb.append("- (empty input field)\n"); lines++
                }
            }
            for (i in 0 until n.childCount) walk(n.getChild(i), depth + 1)
        }
        walk(root, 0)
        return sb.toString().take(MAX_CHARS)
    }

    /** direction = which way the CONTENT should move for the reader: down = see lower content. */
    fun scroll(direction: String): Boolean {
        val dm = resources.displayMetrics
        val w = dm.widthPixels.toFloat(); val h = dm.heightPixels.toFloat()
        val p = Path()
        when (direction) {
            "down" -> { p.moveTo(w / 2, h * 0.72f); p.lineTo(w / 2, h * 0.28f) }
            "up" -> { p.moveTo(w / 2, h * 0.28f); p.lineTo(w / 2, h * 0.72f) }
            "left" -> { p.moveTo(w * 0.2f, h / 2); p.lineTo(w * 0.8f, h / 2) }
            "right" -> { p.moveTo(w * 0.8f, h / 2); p.lineTo(w * 0.2f, h / 2) }
            else -> return false
        }
        val g = GestureDescription.Builder()
            .addStroke(GestureDescription.StrokeDescription(p, 0, 350)).build()
        return dispatchGesture(g, null, null)
    }

    fun clickText(text: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val matches = root.findAccessibilityNodeInfosByText(text)
        for (m in matches) {
            if (m.isPassword) continue
            var n: AccessibilityNodeInfo? = m
            while (n != null && !n.isClickable) n = n.parent
            if (n != null && n.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
        }
        return false
    }

    /** Returns ok | no_field | password_blocked | failed */
    fun typeText(text: String): String {
        val root = rootInActiveWindow ?: return "no_field"
        var f: AccessibilityNodeInfo? = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        if (f == null || !f.isEditable) f = findEditable(root)
        if (f == null) return "no_field"
        if (f.isPassword) return "password_blocked"
        val hint = Build.VERSION.SDK_INT >= 26 && f.isShowingHintText
        val existing = if (hint) "" else (f.text?.toString() ?: "")
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, existing + text)
        }
        return if (f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) "ok" else "failed"
    }

    private fun findEditable(n: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        if (n == null) return null
        if (n.isEditable && n.isVisibleToUser) return n
        for (i in 0 until n.childCount) findEditable(n.getChild(i))?.let { return it }
        return null
    }

    /** Taps WhatsApp's Send button (by view id first, then by label). Only when WhatsApp is on screen. */
    fun tapWhatsAppSend(): Boolean {
        val root = rootInActiveWindow ?: return false
        if (root.packageName?.toString()?.startsWith("com.whatsapp") != true) return false
        for (id in listOf("com.whatsapp:id/send", "com.whatsapp.w4b:id/send")) {
            for (n in root.findAccessibilityNodeInfosByViewId(id))
                if (n.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
        }
        return clickExact(root, listOf("send", "भेजें", "পাঠান", "enviar", "envoyer"))
    }

    private fun clickExact(n: AccessibilityNodeInfo?, labels: List<String>): Boolean {
        if (n == null) return false
        val t = (n.contentDescription ?: n.text)?.toString()?.trim()?.lowercase()
        if (t != null && t in labels && !n.isEditable) {
            var c: AccessibilityNodeInfo? = n
            while (c != null && !c.isClickable) c = c.parent
            if (c != null && c.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
        }
        for (i in 0 until n.childCount) if (clickExact(n.getChild(i), labels)) return true
        return false
    }

    /** Types into the first visible message box, replacing its text. Returns ok | no_field | password_blocked | failed */
    fun typeIntoInput(text: String): String {
        val root = rootInActiveWindow ?: return "no_field"
        val f = findEditable(root) ?: return "no_field"
        if (f.isPassword) return "password_blocked"
        f.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        f.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return if (f.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) "ok" else "failed"
    }

    fun hasEditable(): Boolean = findEditable(rootInActiveWindow) != null

    /** Taps a search icon, search tab or search bar in any app. */
    fun tapSearchEntry(): Boolean {
        val root = rootInActiveWindow ?: return false
        if (clickExact(root, listOf("search", "search icon", "search button", "search or type url", "search youtube",
                "খুঁজুন", "खोजें", "खोज"))) return true
        return clickContaining(root, "search")
    }

    private fun clickContaining(n: AccessibilityNodeInfo?, word: String): Boolean {
        if (n == null) return false
        val t = (n.contentDescription ?: n.text)?.toString()?.lowercase()
        if (t != null && t.contains(word) && !n.isEditable && t.length < 40) {
            var c: AccessibilityNodeInfo? = n
            while (c != null && !c.isClickable) c = c.parent
            if (c != null && c.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
        }
        for (i in 0 until n.childCount) if (clickContaining(n.getChild(i), word)) return true
        return false
    }

    /** Presses the keyboard's Search/Enter action, or taps a Search/Go button. */
    fun submitSearch(): Boolean {
        val root = rootInActiveWindow ?: return false
        val f = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: findEditable(root)
        if (Build.VERSION.SDK_INT >= 30 && f != null &&
            f.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)) return true
        return clickExact(root, listOf("search", "go", "search for", "submit", "enter"))
    }

    /** Taps a Send / Submit button in chat apps such as ChatGPT, Claude or Gemini. */
    fun tapSendButton(): Boolean {
        val root = rootInActiveWindow ?: return false
        return clickExact(root, listOf("send", "send message", "send prompt", "submit", "send now", "send chat", "भेजें", "পাঠান"))
    }

    /** True if a node with one of these exact labels is visible (e.g. the Stop button while an AI is answering). */
    fun hasLabel(labels: List<String>): Boolean = hasLabelIn(rootInActiveWindow, labels)

    private fun hasLabelIn(n: AccessibilityNodeInfo?, labels: List<String>): Boolean {
        if (n == null) return false
        val t = (n.contentDescription ?: n.text)?.toString()?.trim()?.lowercase()
        if (t != null && t in labels) return true
        for (i in 0 until n.childCount) if (hasLabelIn(n.getChild(i), labels)) return true
        return false
    }

    private fun findSwitch(n: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        if (n == null) return null
        val cls = n.className?.toString() ?: ""
        if (n.isCheckable && n.isVisibleToUser &&
            (cls.contains("Switch") || cls.contains("Toggle") || cls.contains("CheckBox"))) return n
        for (i in 0 until n.childCount) findSwitch(n.getChild(i))?.let { return it }
        return null
    }

    /** State of the first visible switch on screen (null if none). Used for Wi-Fi / Bluetooth settings. */
    fun switchState(): Boolean? = findSwitch(rootInActiveWindow)?.isChecked

    fun clickFirstSwitch(): Boolean {
        val sw = findSwitch(rootInActiveWindow) ?: return false
        var c: AccessibilityNodeInfo? = sw
        while (c != null && !c.isClickable) c = c.parent
        return c?.performAction(AccessibilityNodeInfo.ACTION_CLICK) == true
    }

    fun pressKey(key: String): Boolean = when (key) {
        "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
        "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
        "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
        "notifications" -> performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)
        "enter" -> {
            val f = rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
            if (Build.VERSION.SDK_INT >= 30 && f != null)
                f.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
            else false
        }
        else -> false
    }
}
