package com.adion.browse.data

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

data class Bookmark(
    val url: String,
    val title: String,
    val timestampMs: Long = System.currentTimeMillis()
)

data class HistoryEntry(
    val url: String,
    val title: String,
    val timestampMs: Long = System.currentTimeMillis()
)

data class DownloadRecord(
    val id: Long,
    val url: String,
    val fileName: String,
    val mimeType: String,
    val timestampMs: Long = System.currentTimeMillis()
)

class BrowserStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("adion_browser_data", Context.MODE_PRIVATE)

    fun bookmarks(): List<Bookmark> = readArray(KEY_BOOKMARKS).map { obj ->
        Bookmark(
            url = obj.optString("url"),
            title = obj.optString("title"),
            timestampMs = obj.optLong("ts")
        )
    }

    fun toggleBookmark(url: String, title: String): Boolean {
        val current = bookmarks()
        val existing = current.any { it.url == url }
        val next = if (existing) {
            current.filterNot { it.url == url }
        } else {
            listOf(Bookmark(url, title.ifBlank { url })) + current
        }
        writeArray(KEY_BOOKMARKS, next.map { it.toJson() })
        return !existing
    }

    fun removeBookmark(url: String) {
        writeArray(KEY_BOOKMARKS, bookmarks().filterNot { it.url == url }.map { it.toJson() })
    }

    fun history(): List<HistoryEntry> = readArray(KEY_HISTORY).map { obj ->
        HistoryEntry(
            url = obj.optString("url"),
            title = obj.optString("title"),
            timestampMs = obj.optLong("ts")
        )
    }

    fun addHistory(url: String, title: String) {
        val next = (listOf(HistoryEntry(url, title.ifBlank { url })) + history().filterNot { it.url == url })
            .take(MAX_HISTORY)
        writeArray(KEY_HISTORY, next.map { it.toJson() })
    }

    fun clearHistory() {
        writeArray(KEY_HISTORY, emptyList())
    }

    fun downloads(): List<DownloadRecord> = readArray(KEY_DOWNLOADS).map { obj ->
        DownloadRecord(
            id = obj.optLong("id"),
            url = obj.optString("url"),
            fileName = obj.optString("fileName"),
            mimeType = obj.optString("mimeType"),
            timestampMs = obj.optLong("ts")
        )
    }

    fun addDownload(record: DownloadRecord) {
        val next = (listOf(record) + downloads().filterNot { it.id == record.id }).take(MAX_DOWNLOADS)
        writeArray(KEY_DOWNLOADS, next.map { it.toJson() })
    }

    fun clearDownloads() {
        writeArray(KEY_DOWNLOADS, emptyList())
    }

    private fun Bookmark.toJson(): JSONObject = JSONObject()
        .put("url", url).put("title", title).put("ts", timestampMs)

    private fun HistoryEntry.toJson(): JSONObject = JSONObject()
        .put("url", url).put("title", title).put("ts", timestampMs)

    private fun DownloadRecord.toJson(): JSONObject = JSONObject()
        .put("id", id).put("url", url).put("fileName", fileName)
        .put("mimeType", mimeType).put("ts", timestampMs)

    private fun readArray(key: String): List<JSONObject> {
        val raw = prefs.getString(key, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { index -> arr.optJSONObject(index) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun writeArray(key: String, list: List<JSONObject>) {
        prefs.edit().putString(key, JSONArray(list).toString()).apply()
    }

    companion object {
        private const val KEY_BOOKMARKS = "bookmarks"
        private const val KEY_HISTORY = "history"
        private const val KEY_DOWNLOADS = "downloads"
        private const val MAX_HISTORY = 300
        private const val MAX_DOWNLOADS = 100
    }
}
