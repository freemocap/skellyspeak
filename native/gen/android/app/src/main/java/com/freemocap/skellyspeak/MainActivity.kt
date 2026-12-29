package com.freemocap.skellyspeak

import android.os.Bundle
import android.content.Context
import android.view.View
import android.view.WindowManager
import androidx.activity.OnBackPressedCallback
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  companion object {
    init { System.loadLibrary("skellyspeak_core") }
  }


  private external fun initializeCredentials(context: Context)

  override fun onCreate(savedInstanceState: Bundle?) {
    // This has to be settled before there is anything to draw.
    val accelerated = WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
    if (Drawing.byChip(this)) window.setFlags(accelerated, accelerated)
    initializeCredentials(applicationContext)
    super.onCreate(savedInstanceState)
    // Back leads one step out in the app itself for as long as there is one. This is asked last: whoever is all the way
    // out leaves the app as it is, and finds it like that when they come back.
    onBackPressedDispatcher.addCallback(object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() { moveTaskToBack(true) }
    })
    // Keep the WebView inside system bars and cutouts, including edge-to-edge
    // Android windows. Only zero the insets handled here; IME resizing remains
    // owned by the window and WebView.
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, windowInsets ->
      val types = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      val insets = windowInsets.getInsets(types)
      view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
      WindowInsetsCompat.Builder(windowInsets)
        .setInsets(types, Insets.NONE)
        .build()
    }
    ViewCompat.requestApplyInsets(content)
  }
}
