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
    private val avatar: android.graphics.Bitmap? = try {
        android.graphics.BitmapFactory.decodeResource(ctx.resources, R.drawable.arushi_avatar)
    } catch (e: Exception) { null }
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

        // picture avatar (face crop in a circle) + lip-sync + blink
        val bmp = avatar
        val rr = width * 0.36f * (1f + 0.03f * sin(t) + 0.03f * talk)
        val bob = if (state == "speaking") -rr * 0.06f * talk else 0f
        val q = 2f * rr / 300f                       // one 512-unit of the picture, in pixels
        fun px(x: Float) = cx - rr + (x - 65f) * q
        fun py(y: Float) = cy - rr + (y - 100f) * q + bob
        c.save()
        if (bmp != null) {
            val u = bmp.width / 512f
            val m = android.graphics.Matrix()
            m.setScale(q / u, q / u)
            m.postTranslate(cx - rr - 65f * q, cy - rr - 100f * q + bob)
            val sh = android.graphics.BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP)
            sh.setLocalMatrix(m)
            fill.shader = sh; fill.alpha = 255
            c.drawCircle(cx, cy, rr, fill)
            fill.shader = null
            val skin = 0xFFE2BFB9.toInt()
            val lash = 0xFF3B2326.toInt()
            // eyelids: blink every cycle, closed while sleeping
            val blink = phase > 0.92f && phase < 0.97f
            val closed = state == "sleep"
            if (blink || closed) {
                val eyes = arrayOf(floatArrayOf(147f, 236f, 33f), floatArrayOf(281f, 236f, 34f))
                line.color = lash; line.strokeWidth = q * 3.2f
                for (e in eyes) {
                    fill.color = skin; fill.alpha = 255
                    rect.set(px(e[0] - e[2]), py(e[1] - 30f), px(e[0] + e[2]), py(e[1] + 30f))
                    c.drawOval(rect, fill)
                    rect.set(px(e[0] - e[2]), py(e[1] + 2f), px(e[0] + e[2]), py(e[1] + 36f))
                    c.drawArc(rect, 20f, 140f, false, line)
                }
            }
            // mouth follows the speaking animation
            if (state == "speaking") {
                fill.color = 0xFFDEC3C1.toInt(); fill.alpha = 255
                rect.set(px(184f), py(295f), px(212f), py(317f)); c.drawOval(rect, fill)
                val h = (1.5f + 8f * talk) * q
                fill.color = 0xFF6F2A3A.toInt()
                rect.set(px(198f) - 10f * q, py(306f) - h, px(198f) + 10f * q, py(306f) + h); c.drawOval(rect, fill)
                if (talk > 0.35f) { fill.color = 0xFFE8808A.toInt(); rect.set(px(198f) - 6f * q, py(306f) + h * 0.2f, px(198f) + 6f * q, py(306f) + h * 0.85f); c.drawOval(rect, fill) }
            }
        }
        line.color = col[1]; line.strokeWidth = rr * 0.09f
        c.drawCircle(cx, cy, rr, line)
        c.restore()

        // sleepy z
        if (state == "sleep") {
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
