package com.arushi.assistant

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/** Listens for "Hey Arushi" using Android's speech recognizer while no voice session is running. */
class WakeWord(private val ctx: Context, private val onWake: () -> Unit) {
    private val h = Handler(Looper.getMainLooper())
    private var rec: SpeechRecognizer? = null
    @Volatile private var running = false

    fun start() {
        if (running) return
        if (!SpeechRecognizer.isRecognitionAvailable(ctx)) return
        running = true
        listen()
    }

    fun stop() {
        running = false
        h.removeCallbacksAndMessages(null)
        try { rec?.cancel(); rec?.destroy() } catch (e: Exception) {}
        rec = null
    }

    private fun listen() {
        if (!running) return
        try {
            rec?.destroy()
            val r = SpeechRecognizer.createSpeechRecognizer(ctx)
            rec = r
            r.setRecognitionListener(listener)
            val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.packageName)
            }
            r.startListening(i)
        } catch (e: Exception) {
            h.postDelayed({ listen() }, 3000)
        }
    }

    private fun fire() {
        if (!running) return
        stop()
        onWake()
    }

    private fun hit(b: Bundle?): Boolean {
        val l = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: return false
        return l.any { isWake(it) }
    }

    private val listener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) {}
        override fun onBeginningOfSpeech() {}
        override fun onRmsChanged(rmsdB: Float) {}
        override fun onBufferReceived(buffer: ByteArray?) {}
        override fun onEndOfSpeech() {}
        override fun onEvent(eventType: Int, params: Bundle?) {}
        override fun onPartialResults(partialResults: Bundle?) { if (hit(partialResults)) fire() }
        override fun onResults(results: Bundle?) { if (hit(results)) fire() else if (running) h.postDelayed({ listen() }, 200) }
        override fun onError(error: Int) {
            if (!running) return
            when (error) {
                SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> h.postDelayed({ listen() }, 300)
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> h.postDelayed({ listen() }, 1500)
                SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> h.postDelayed({ listen() }, 5000)
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> running = false
                else -> h.postDelayed({ listen() }, 2000)
            }
        }
    }

    companion object {
        private val names = setOf(
            "arushi", "aarushi", "arushee", "aroshi", "arusi", "arushy", "aarushee", "arushii",
            "आरुषि", "अरुषि", "আরুশি", "আরুষি"
        )

        private fun lev(a: String, b: String): Int {
            val d = Array(a.length + 1) { IntArray(b.length + 1) }
            for (i in 0..a.length) d[i][0] = i
            for (j in 0..b.length) d[0][j] = j
            for (i in 1..a.length) for (j in 1..b.length)
                d[i][j] = minOf(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + if (a[i - 1] == b[j - 1]) 0 else 1)
            return d[a.length][b.length]
        }

        fun isWake(s: String): Boolean {
            val words = s.lowercase().split(Regex("[^\\p{L}]+")).filter { it.isNotEmpty() }
            return words.any { it in names || (it.length in 5..8 && lev(it, "arushi") <= 1) }
        }
    }
}
