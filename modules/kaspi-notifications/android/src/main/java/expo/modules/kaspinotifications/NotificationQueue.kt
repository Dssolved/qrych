package expo.modules.kaspinotifications

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Collected notifications wait in a JSON-lines file until the app moves them into its database.
 * The listener service and the module run in the same process, so a lock is enough.
 */
object NotificationQueue {
  private fun file(context: Context) = File(context.filesDir, "kaspi-notifications.jsonl")

  @Synchronized
  fun append(context: Context, entry: JSONObject) {
    file(context).appendText(entry.toString() + "\n")
  }

  /** Everything collected so far; the queue is emptied. */
  @Synchronized
  fun drain(context: Context): List<String> {
    val f = file(context)
    if (!f.exists()) return emptyList()
    val lines = f.readLines().filter { it.isNotBlank() }
    f.delete()
    return lines
  }
}
