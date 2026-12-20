package com.arushi.assistant

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.sin

/** A cute animated face that is drawn on a small floating bubble. */
class BubbleView(ctx: Context) : View(ctx) {
    var state: String = "sleep"
        set(v) { field = v; invalidate() }

    private var phase = 0f
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val rect = RectF()
    private val clipPath = android.graphics.Path()
    private val bmpPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    private val face: android.graphics.Bitmap? = try {
        android.graphics.BitmapFactory.decodeResource(ctx.resources, R.drawable.maya_face)
    } catch (e: Throwable) { null }
    private val ink = 0xFF1B1030.toInt()
    private val anim = ValueAnimator.ofFloat(0f, 1f).apply {
        duration = 2400; repeatCount = ValueAnimator.INFINITE; interpolator = LinearInterpolator()
        addUpdateListener { phase = it.animatedValue as Float; invalidate() }
    }

    override fun onAttachedToWindow() { super.onAttachedToWindow(); anim.start() }
    override fun onDetachedFromWindow() { anim.cancel(); super.onDetachedFromWindow() }

    private fun palette(): IntArray = when (state) {
        "listening" -> intArrayOf(0xFFA5D8FF.toInt(), 0xFF3B82F6.toInt(), 0xFF1E3A8A.toInt())
        "speaking" -> intArrayOf(0xFFFBCFE8.toInt(), 0xFFEC4899.toInt(), 0xFF831843.toInt())
        "connecting" -> intArrayOf(0xFFFDE68A.toInt(), 0xFFF59E0B.toInt(), 0xFF92400E.toInt())
        "error" -> intArrayOf(0xFFFECDD3.toInt(), 0xFFE11D48.toInt(), 0xFF5F0F25.toInt())
        else -> intArrayOf(0xFFC4B5FD.toInt(), 0xFF7C3AED.toInt(), 0xFF3B1A82.toInt())
    }

    override fun onDraw(c: Canvas) {
        val cx = width / 2f
        val cy = height / 2f
        val t = phase * 2f * Math.PI.toFloat()
        val talk = if (state == "speaking") abs(sin(t * 4f)) else 0f
        val r = width * 0.32f * (1f + 0.035f * sin(t) + 0.04f * talk)
        val col = palette()

        // soft pulsing glow
        fill.shader = null; fill.style = Paint.Style.FILL
        fill.color = col[1]; fill.alpha = (80 * (1f - phase)).toInt()
        c.drawCircle(cx, cy, r * (1.05f + 0.4f * phase), fill)

        // character face (the new anime girl) inside a coloured ring
        val sleeping = state == "sleep"
        fill.alpha = 255
        fill.shader = RadialGradient(cx - r * 0.35f, cy - r * 0.4f, r * 1.9f, col,
            floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        c.drawCircle(cx, cy, r * 1.1f, fill)
        fill.shader = null
        val fb = face
        if (fb != null) {
            clipPath.reset(); clipPath.addCircle(cx, cy, r, android.graphics.Path.Direction.CW)
            c.save(); c.clipPath(clipPath)
            val bob = if (state == "speaking") talk * r * 0.05f else sin(t) * r * 0.02f
            rect.set(cx - r, cy - r - bob, cx + r, cy + r - bob)
            c.drawBitmap(fb, null, rect, bmpPaint)
            if (sleeping) { fill.color = 0xFF1B1030.toInt(); fill.alpha = 70; c.drawCircle(cx, cy, r, fill); fill.alpha = 255 }
            c.restore()
        }

        // sleepy z
        if (sleeping) {
            fill.color = Color.WHITE; fill.alpha = (200 * (1f - phase)).toInt()
            fill.textSize = r * 0.55f
            c.drawText("z", cx + r * 0.7f, cy - r * 0.55f - phase * r * 0.4f, fill)
        }
    }
}

/** Floating, draggable bubble shown over other apps. Tap it to open Arushi. */
class Overlay(private val ctx: Context) {
    private val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val density = ctx.resources.displayMetrics.density
    private fun dp(v: Int) = (v * density).toInt()

    private var root: LinearLayout? = null
    private var bubble: BubbleView? = null
    private var caption: TextView? = null
    private var lastState = "sleep"

    private val lp = WindowManager.LayoutParams(
        WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
        if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
        PixelFormat.TRANSLUCENT
    ).apply { gravity = Gravity.TOP or Gravity.START; x = dp(8); y = dp(240) }

    fun show() {
        if (root != null) return
        val r = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER_HORIZONTAL }
        val b = BubbleView(ctx)
        r.addView(b, LinearLayout.LayoutParams(dp(78), dp(78)))
        val cap = TextView(ctx).apply {
            setTextColor(Color.WHITE); textSize = 11f; gravity = Gravity.CENTER
            setPadding(dp(10), dp(3), dp(10), dp(3))
            background = GradientDrawable().apply { cornerRadius = dp(12).toFloat(); setColor(0xCC1B1030.toInt()) }
        }
        r.addView(cap, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))

        var downX = 0f; var downY = 0f; var startX = 0; var startY = 0; var moved = false
        r.setOnTouchListener { _, e ->
            when (e.action) {
                MotionEvent.ACTION_DOWN -> { downX = e.rawX; downY = e.rawY; startX = lp.x; startY = lp.y; moved = false; true }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - downX; val dy = e.rawY - downY
                    if (abs(dx) > 10 || abs(dy) > 10) moved = true
                    if (moved) { lp.x = startX + dx.toInt(); lp.y = startY + dy.toInt(); try { wm.updateViewLayout(r, lp) } catch (e: Exception) {} }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        try {
                            ctx.startActivity(Intent(ctx, MainActivity::class.java)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
                        } catch (ex: Exception) { Log.d("Arushi", "bubble tap: ${ex.message}") }
                    }
                    true
                }
                else -> false
            }
        }
        try {
            wm.addView(r, lp)
            root = r; bubble = b; caption = cap
            setState(lastState)
        } catch (e: Exception) { Log.d("Arushi", "overlay add failed: ${e.message}") }
    }

    fun hide() {
        root?.let { try { wm.removeView(it) } catch (e: Exception) {} }
        root = null; bubble = null; caption = null
    }

    fun setState(s: String) {
        lastState = s
        bubble?.state = s
        caption?.text = when (s) {
            "connecting" -> "Connecting…"
            "listening" -> "Listening…"
            "speaking" -> "Speaking…"
            "error" -> "Oops"
            else -> "Say “Hey Arushi”"
        }
    }
}
