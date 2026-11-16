package expo.modules.kaspinotifications

import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class KaspiNotificationsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KaspiNotifications")

    /** Whether the user allowed QRych to read notifications (system settings → notification access). */
    Function("isEnabled") {
      val context = appContext.reactContext ?: return@Function false
      val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: ""
      // exact package match: "kz.qrych.app" is a prefix of "kz.qrych.app.dev"
      enabled.split(':').any { ComponentName.unflattenFromString(it)?.packageName == context.packageName }
    }

    /** Opens the system screen where notification access is granted; false if there is no activity. */
    Function("openSettings") {
      val activity = appContext.currentActivity ?: return@Function false
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(
          Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
          ComponentName(activity, KaspiNotificationListener::class.java).flattenToString()
        )
      } else {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      }
      activity.startActivity(intent)
      true
    }

    /** Collected notifications not yet acknowledged, as JSON strings (see NotificationQueue). */
    Function("drain") {
      val context = appContext.reactContext ?: return@Function emptyList<String>()
      NotificationQueue.drain(context)
    }

    /** What the last drain gave is saved: the native side forgets it. */
    Function("ack") {
      val context = appContext.reactContext ?: return@Function Unit
      NotificationQueue.ack(context)
    }
  }
}
