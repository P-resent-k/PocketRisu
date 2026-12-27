package app.pocketrisu.fold.webview

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import app.pocketrisu.fold.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.atomic.AtomicInteger

interface RisuBridgeCallbacks {
    fun onBridgeReady()
    fun onWebNotification(title: String, body: String)
    fun onStageChanged(stageName: String, characterName: String, auxCompleted: Int, auxTotal: Int)
    fun onHudTelemetry(
        stageName: String,
        characterName: String,
        roleLabel: String,
        thinkTokens: Int,
        outputTokens: Int,
        tokPerSec: String,
        auxCompleted: Int,
        auxTotal: Int,
        forceOverride: Boolean
    )
    fun onTurnCompleted(characterName: String, preview: String, auxTotal: Int)
    fun onTurnFailed(reason: String)
    fun onCharacterAvatar(characterName: String, jpegBytes: ByteArray)
    fun onBlobDownload(dataUrl: String, mimeType: String, fileName: String)
    fun onDownloadStatusMessage(message: String)
    fun onRequestAppState()
    fun onSetAppPreference(key: String, boolValue: Boolean?, intValue: Int?)
    fun onOpenNativeSettings()
    fun onTriggerNowBarTest()
    fun onReloadRequested()
}

/**
 * Handles origin-scoped WebMessageListener JSON envelopes from `assets/bridge.js`
 * and chunked downloads from both main frame and sandboxed V3 plugin subframes (`assets/subframe_download.js`).
 */
class RisuMessageDispatcher(
    private val appContext: Context,
    private val callbacks: RisuBridgeCallbacks
) {
    companion object {
        const val MAIN_CHANNEL_NAME = "RisuFoldChannel"
        const val SUBFRAME_DOWNLOAD_CHANNEL = "RisuSubframeDownload"
        private const val TAG = "RisuFoldBridge"
        private const val MAX_AVATAR_BASE64_LEN = 8192
        // Our scripts keep one envelope in flight per transfer; anything far beyond that is a flood
        private const val MAX_QUEUED_ENVELOPES = 64
        private const val DOWNLOAD_ENVELOPE_PREFIX = "{\"type\":\"download-"
    }

    // One worker, FIFO: envelopes run strictly in the order the UI thread received them.
    // Owned here rather than by viewModelScope so cleanup() can still delete staging files.
    @OptIn(ExperimentalCoroutinesApi::class)
    private val downloadScope = CoroutineScope(SupervisorJob() + Dispatchers.IO.limitedParallelism(1))
    private val queuedEnvelopes = AtomicInteger()
    private val stagingDir = File(appContext.cacheDir, "chunked_downloads")
    private val downloads = ChunkedDownloadAssembler(stagingDir, commit = ::commitFileToDownloads)

    init {
        downloadScope.launch { stagingDir.listFiles()?.forEach { it.delete() } }
    }

    /** [reply] posts an acknowledgement back to the frame that sent the message; safe from any thread. */
    fun dispatchMainMessage(rawJson: String?, reply: (String) -> Unit) {
        if (rawJson.isNullOrBlank()) return
        if (rawJson.startsWith(DOWNLOAD_ENVELOPE_PREFIX)) {
            // Up to ~350 KB of base64 each: parse on the download worker, not the UI thread
            dispatchDownload("main", rawJson, reply)
            return
        }
        val json = runCatching { JSONObject(rawJson) }.getOrNull() ?: return
        when (json.optString("type")) {
            "debug-trace" -> {
                val msg = json.optString("message")
                if (BuildConfig.DEBUG && msg.isNotBlank()) {
                    Log.d(TAG, "[JS] $msg")
                }
            }
            "bridge-ready" -> {
                if (BuildConfig.DEBUG) Log.d(TAG, "onBridgeReady()")
                // First message of a new top-level document: the previous one's transfers are dead
                abortDownloads()
                callbacks.onBridgeReady()
            }
            "web-notification" -> {
                val title = json.optString("title").trim()
                val body = json.optString("body").trim()
                if (BuildConfig.DEBUG) Log.d(TAG, "onWebNotification(title=$title, bodyLen=${body.length})")
                callbacks.onWebNotification(title, body)
            }
            "stage-changed" -> {
                val stage = json.optString("stageName").trim()
                val charName = json.optString("characterName").trim()
                val done = json.optInt("auxCompleted", 0).coerceAtLeast(0)
                val total = json.optInt("auxTotal", 0).coerceAtLeast(0)
                if (BuildConfig.DEBUG) Log.d(TAG, "onStageChanged(stage=$stage, char=$charName, aux=$done/$total)")
                callbacks.onStageChanged(stage, charName, done, total)
            }
            "hud-telemetry" -> {
                val stage = json.optString("stageName").trim()
                val charName = json.optString("characterName").trim()
                val role = json.optString("roleLabel").trim()
                val think = json.optInt("thinkTokens", 0).coerceAtLeast(0)
                val out = json.optInt("outputTokens", 0).coerceAtLeast(0)
                val speed = json.optString("tokPerSec").trim()
                val done = json.optInt("auxCompleted", 0).coerceAtLeast(0)
                val total = json.optInt("auxTotal", 0).coerceAtLeast(0)
                val force = json.optBoolean("forceOverride", false)
                if (BuildConfig.DEBUG) {
                    Log.d(TAG, "onHudTelemetry(stage=$stage, char=$charName, role=$role, think=$think, out=$out, speed=$speed, aux=$done/$total, force=$force)")
                }
                callbacks.onHudTelemetry(stage, charName, role, think, out, speed, done, total, force)
            }
            "turn-completed" -> {
                val charName = json.optString("characterName").trim()
                val preview = json.optString("preview").trim()
                val total = json.optInt("auxTotal", 0).coerceAtLeast(0)
                if (BuildConfig.DEBUG) Log.d(TAG, "onTurnCompleted(char=$charName, auxTotal=$total, previewLen=${preview.length})")
                callbacks.onTurnCompleted(charName, preview, total)
            }
            "turn-failed" -> {
                val reason = json.optString("reason").trim()
                if (BuildConfig.DEBUG) Log.d(TAG, "onTurnFailed(reason='$reason')")
                callbacks.onTurnFailed(reason)
            }
            "character-avatar" -> {
                val charName = json.optString("characterName").trim()
                val jpegB64 = json.optString("jpeg").trim()
                if (charName.isNotEmpty() && jpegB64.isNotEmpty() && jpegB64.length <= MAX_AVATAR_BASE64_LEN) {
                    runCatching { Base64.decode(jpegB64, Base64.DEFAULT) }.getOrNull()?.let { bytes ->
                        if (bytes.isNotEmpty()) {
                            callbacks.onCharacterAvatar(charName, bytes)
                        }
                    }
                }
            }
            "blob-download" -> {
                val dataUrl = json.optString("dataUrl")
                if (dataUrl.isNotBlank()) {
                    callbacks.onBlobDownload(
                        dataUrl = dataUrl,
                        mimeType = json.optString("mimeType").trim().ifBlank { "application/octet-stream" },
                        fileName = json.optString("fileName").trim().ifBlank { "risu_export_${System.currentTimeMillis()}" }
                    )
                }
            }
            "app-request-state" -> callbacks.onRequestAppState()
            "app-set-pref" -> {
                val key = json.optString("key").trim()
                if (key.isNotEmpty() && json.has("value")) {
                    val raw = json.opt("value")
                    val boolVal = raw as? Boolean
                    val intVal = (raw as? Number)?.toInt()
                    callbacks.onSetAppPreference(key, boolVal, intVal)
                }
            }
            "app-open-settings" -> callbacks.onOpenNativeSettings()
            "app-test-nowbar" -> callbacks.onTriggerNowBarTest()
            "app-reload" -> callbacks.onReloadRequested()
        }
    }

    fun dispatchSubframeDownloadMessage(rawJson: String?, reply: (String) -> Unit) {
        if (rawJson.isNullOrBlank()) return
        dispatchDownload("sub", rawJson, reply)
    }

    private fun dispatchDownload(channel: String, rawJson: String, reply: (String) -> Unit) {
        if (queuedEnvelopes.incrementAndGet() > MAX_QUEUED_ENVELOPES) {
            queuedEnvelopes.decrementAndGet()
            return
        }
        downloadScope.launch {
            queuedEnvelopes.decrementAndGet()
            val json = runCatching { JSONObject(rawJson) }.getOrNull() ?: return@launch
            val id = json.optString("id").trim()
            if (id.isEmpty()) return@launch
            val key = "$channel:$id"
            val seq = json.optInt("seq", -1)
            val type = json.optString("type")
            val result = when (type) {
                "download-begin" -> downloads.begin(
                    key = key,
                    rawName = json.optString("name"),
                    rawMime = json.optString("mime"),
                    sizeBytes = json.optLong("size", -1L)
                )
                "download-chunk" -> downloads.chunk(key, seq, json.optString("data"))
                "download-end" -> downloads.end(key, json.optInt("chunks", -1))
                "download-error" -> {
                    downloads.abort(key)
                    callbacks.onDownloadStatusMessage("파일 다운로드에 실패했습니다.")
                    return@launch
                }
                else -> return@launch
            }
            when (result) {
                is ChunkedDownloadAssembler.Result.Completed ->
                    callbacks.onDownloadStatusMessage("다운로드 완료: ${result.fileName}")
                is ChunkedDownloadAssembler.Result.Failed ->
                    callbacks.onDownloadStatusMessage(result.message)
                else -> Unit
            }
            val ok = result is ChunkedDownloadAssembler.Result.Accepted ||
                result is ChunkedDownloadAssembler.Result.Completed
            reply(
                JSONObject()
                    .put("type", "download-ack")
                    .put("id", id)
                    .put("step", type)
                    .put("seq", seq)
                    .put("ok", ok)
                    .toString()
            )
        }
    }

    /** The document that owned these transfers is gone, so they can never finish. */
    fun abortDownloads() {
        downloadScope.launch { downloads.abortAll() }
    }

    private fun commitFileToDownloads(source: File, fileName: String, mimeType: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                put(MediaStore.Downloads.MIME_TYPE, mimeType)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val resolver = appContext.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: error("Cannot create download entry")
            try {
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(source).use { input ->
                        input.copyTo(out)
                    }
                } ?: error("Cannot open download output stream")
                val done = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                resolver.update(uri, done, null, null)
            } catch (e: Throwable) {
                runCatching { resolver.delete(uri, null, null) }
                throw e
            }
        } else {
            val dir = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: appContext.filesDir
            dir.mkdirs()
            val dest = File(dir, fileName)
            FileInputStream(source).use { input ->
                FileOutputStream(dest).use { out ->
                    input.copyTo(out)
                }
            }
        }
    }

    fun cleanup() {
        downloadScope.launch { downloads.abortAll() }.invokeOnCompletion { downloadScope.cancel() }
    }
}
