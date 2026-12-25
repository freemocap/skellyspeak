package com.freemocap.skellyspeak

import android.content.Context
import android.os.Build
import android.webkit.WebView
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Whether the app is drawn by the phone's graphics chip.
 *
 * It is, unless the chip has failed here. Without it the processor draws everything. That is slow, and WebView 153 to 160 then
 * squashes whatever fills only a part of its layer. But where the chip has failed the screen only flashes white, and closing the
 * app is all that is left. So the next start goes without the chip, until the system, WebView or this app is another version.
 * See docs/notes/android-squashed-pictures-2026-12-25.md.
 */
internal object Drawing {
    private const val STORE = "drawing"
    private const val FAILED_WITH = "chip_failed_with"
    private const val LOOKED_AT = "looked_at"
    /** A chip that has failed is complained about dozens of times a second. A single complaint comes and goes. */
    private const val COMPLAINTS = 12

    fun failed(log: Sequence<String>): Boolean = log.count { DiagnosticArchive.graphicsCode(it) != null } >= COMPLAINTS

    /** To be asked once, before there is anything to draw. */
    fun byChip(context: Context): Boolean {
        val store = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
        val here = listOf(Build.FINGERPRINT, webView(), context.packageManager.getPackageInfo(context.packageName, 0).versionName).joinToString("|")
        if (store.getString(FAILED_WITH, null) == here) return false
        val since = store.getLong(LOOKED_AT, 0)
        val failed = since > 0 && failed(ownLog(since))
        store.edit().putLong(LOOKED_AT, System.currentTimeMillis() / 1000).apply { if (failed) putString(FAILED_WITH, here) }.apply()
        return !failed
    }

    private fun webView(): String? = if (Build.VERSION.SDK_INT >= 26) WebView.getCurrentWebViewPackage()?.versionName else null

    /** What the system has written down since then. An app is only ever shown its own lines. A start must not wait for
     * them, so no answer counts as nothing written down. */
    private fun ownLog(since: Long): Sequence<String> {
        val reader = Executors.newSingleThreadExecutor()
        var process: Process? = null
        return try {
            process = ProcessBuilder("/system/bin/logcat", "-d", "-v", "raw", "-t", "$since.000").redirectErrorStream(true).start()
            val running = process
            reader.submit<List<String>> { running.inputStream.bufferedReader().useLines { it.toList() } }.get(400, TimeUnit.MILLISECONDS).asSequence()
        } catch (_: Exception) {
            emptySequence()
        } finally {
            process?.destroy()
            reader.shutdownNow()
        }
    }
}
