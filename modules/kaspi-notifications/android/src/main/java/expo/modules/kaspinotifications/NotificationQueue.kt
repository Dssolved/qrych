package expo.modules.kaspinotifications

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Collected notifications wait in a JSON-lines file until the app moves them into its database.
 * The listener service and the module run in the same process, so a lock is enough.
 *
 * Reading is two steps, so a failed or interrupted write to the database loses nothing: [drain] moves
 * the queue into a "taken" file and returns it, [ack] deletes that file once the app has saved it.
 * A taken file that was never acknowledged is returned again with whatever came since (the app skips
 * the ones it already has by their uid).
 */
object NotificationQueue {
  /** About 4–5 thousand notifications: months of a busy account. Past it the oldest go, and say so. */
  private const val MAX_BYTES = 2_000_000L
  private const val KEEP_LINES = 3_000

  private fun queue(context: Context) = File(context.filesDir, "kaspi-notifications.jsonl")
  private fun taken(context: Context) = File(context.filesDir, "kaspi-notifications.taken.jsonl")

  @Synchronized
  fun append(context: Context, entry: JSONObject) {
    val f = queue(context)
    f.appendText(entry.toString() + "\n")
    if (f.length() > MAX_BYTES) trim(f)
  }

  /** Keeps the newest lines and one line in front of them telling how many were dropped. */
  private fun trim(f: File) {
    val lines = f.readLines().filter { it.isNotBlank() }
    val dropped = lines.size - KEEP_LINES
    if (dropped <= 0) return
    val now = System.currentTimeMillis()
    val note = JSONObject().apply {
      put("package", "qrych")
      put("key", "dropped|$now")
      put("postTime", now)
      put("title", "QRych")
      put("text", "dropped:$dropped")
    }
    f.writeText((listOf(note.toString()) + lines.takeLast(KEEP_LINES)).joinToString("\n", postfix = "\n"))
  }

  /** Everything not yet acknowledged: the earlier taken lines, then the new ones. The queue is emptied. */
  @Synchronized
  fun drain(context: Context): List<String> {
    val q = queue(context)
    val t = taken(context)
    if (q.exists()) {
      if (t.exists()) {
        t.appendText(q.readText())
        q.delete()
      } else {
        q.renameTo(t)
      }
    }
    if (!t.exists()) return emptyList()
    return t.readLines().filter { it.isNotBlank() }
  }

  /** The app saved what [drain] gave it: forget it. */
  @Synchronized
  fun ack(context: Context) {
    taken(context).delete()
  }
}
