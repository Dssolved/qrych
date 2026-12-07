package expo.modules.kaspinotifications

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/**
 * Stores Kaspi notifications as they are (title, texts, time) for QRych to learn their formats.
 * Notifications of every other app are ignored and never leave the system.
 */
class KaspiNotificationListener : NotificationListenerService() {
  override fun onNotificationPosted(sbn: StatusBarNotification) {
    record(sbn)
  }

  // notifications already in the shade when access is granted
  override fun onListenerConnected() {
    activeNotifications?.forEach { record(it) }
  }

  private fun record(sbn: StatusBarNotification) {
    // Kaspi.kz only: another app with "kaspi" in its name must not slip in a push (KASPI_PACKAGE in kaspiNotifications.ts)
    if (sbn.packageName != "kz.kaspi.mobile") return
    val notification = sbn.notification
    // a group summary repeats its children
    if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    val extras = notification.extras
    val entry = JSONObject().apply {
      put("package", sbn.packageName)
      put("key", sbn.key)
      put("postTime", sbn.postTime)
      put("title", extras.getCharSequence(Notification.EXTRA_TITLE)?.toString())
      put("text", extras.getCharSequence(Notification.EXTRA_TEXT)?.toString())
      put("bigText", extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString())
      put("subText", extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString())
      extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.let { lines ->
        put("lines", JSONArray(lines.map { it.toString() }))
      }
      put("category", notification.category)
      put("channel", notification.channelId)
    }
    NotificationQueue.append(applicationContext, entry)
  }
}
