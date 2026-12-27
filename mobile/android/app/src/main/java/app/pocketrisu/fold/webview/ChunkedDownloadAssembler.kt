package app.pocketrisu.fold.webview

import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.util.Base64

/**
 * Reassembles `download-begin` / `download-chunk` / `download-end` envelopes into a staging file and
 * hands it to [commit] only when every chunk arrived in order and the byte count matches.
 *
 * Not thread-safe on purpose: [RisuMessageDispatcher] confines every call to one serial dispatcher.
 */
class ChunkedDownloadAssembler(
    private val stagingDir: File,
    private val maxFileBytes: Long = MAX_FILE_BYTES,
    private val maxTotalBytes: Long = MAX_TOTAL_BYTES,
    private val maxConcurrent: Int = MAX_CONCURRENT_TRANSFERS,
    private val idleTimeoutMs: Long = IDLE_TIMEOUT_MS,
    private val nowMs: () -> Long = System::currentTimeMillis,
    private val commit: (source: File, fileName: String, mimeType: String) -> Unit
) {
    companion object {
        const val MAX_FILE_BYTES = 512L * 1024L * 1024L
        const val MAX_TOTAL_BYTES = 1024L * 1024L * 1024L
        const val MAX_CONCURRENT_TRANSFERS = 4
        const val IDLE_TIMEOUT_MS = 60_000L
    }

    sealed interface Result {
        /** The step was applied; the page may send the next one. */
        data object Accepted : Result
        data class Completed(val fileName: String) : Result
        /** The transfer was rejected or aborted by this step. */
        data class Failed(val message: String) : Result
        /** No such transfer: it already failed, was aborted, or never began. */
        data object Unknown : Result
    }

    private class Transfer(
        val fileName: String,
        val mimeType: String,
        val expectedBytes: Long,
        val tempFile: File,
        val out: OutputStream,
        var lastActivityMs: Long
    ) {
        var writtenBytes = 0L
        var nextSeq = 0
    }

    private val transfers = HashMap<String, Transfer>()

    val activeCount: Int get() = transfers.size

    fun begin(key: String, rawName: String, rawMime: String, sizeBytes: Long): Result {
        abort(key)
        abortIdle()

        if (sizeBytes < 0L) return Result.Failed("파일 크기를 확인할 수 없어 저장하지 못했습니다.")
        if (sizeBytes > maxFileBytes) return Result.Failed("파일이 너무 커서 저장할 수 없습니다.")
        if (transfers.size >= maxConcurrent ||
            transfers.values.sumOf { it.expectedBytes } + sizeBytes > maxTotalBytes
        ) {
            return Result.Failed("진행 중인 다운로드가 많습니다. 잠시 후 다시 시도해 주세요.")
        }

        val mime = rawMime.trim().ifBlank { "application/octet-stream" }
        return runCatching {
            stagingDir.mkdirs()
            val temp = File.createTempFile("dl_", ".part", stagingDir)
            transfers[key] = Transfer(
                fileName = sanitizeFileName(rawName, mime),
                mimeType = mime,
                expectedBytes = sizeBytes,
                tempFile = temp,
                out = BufferedOutputStream(FileOutputStream(temp)),
                lastActivityMs = nowMs()
            )
            Result.Accepted
        }.getOrElse { Result.Failed("다운로드 준비에 실패했습니다.") }
    }

    fun chunk(key: String, seq: Int, base64Data: String): Result {
        val transfer = transfers[key] ?: return Result.Unknown
        val failure = runCatching {
            check(seq == transfer.nextSeq) { "expected chunk ${transfer.nextSeq}, got $seq" }
            val bytes = Base64.getDecoder().decode(base64Data)
            check(transfer.writtenBytes + bytes.size <= transfer.expectedBytes) { "more bytes than declared" }
            transfer.out.write(bytes)
            transfer.writtenBytes += bytes.size
            transfer.nextSeq += 1
            transfer.lastActivityMs = nowMs()
        }.exceptionOrNull() ?: return Result.Accepted

        abort(key)
        return Result.Failed(
            if (failure is IOException) "파일 저장 중 오류가 발생했습니다."
            else "다운로드 데이터가 손상되어 저장하지 않았습니다."
        )
    }

    fun end(key: String, chunkCount: Int): Result {
        val transfer = transfers.remove(key) ?: return Result.Unknown
        try {
            transfer.out.close()
            if (chunkCount != transfer.nextSeq || transfer.writtenBytes != transfer.expectedBytes) {
                return Result.Failed("다운로드 데이터가 손상되어 저장하지 않았습니다.")
            }
            commit(transfer.tempFile, transfer.fileName, transfer.mimeType)
            return Result.Completed(transfer.fileName)
        } catch (e: Exception) {
            return Result.Failed("파일 저장에 실패했습니다.")
        } finally {
            runCatching { transfer.out.close() }
            transfer.tempFile.delete()
        }
    }

    fun abort(key: String): Boolean {
        val transfer = transfers.remove(key) ?: return false
        runCatching { transfer.out.close() }
        transfer.tempFile.delete()
        return true
    }

    fun abortAll() {
        transfers.keys.toList().forEach { abort(it) }
    }

    /** Frees slots held by frames that vanished mid-transfer (closed plugin window, navigation). */
    private fun abortIdle() {
        val now = nowMs()
        transfers.filterValues { now - it.lastActivityMs > idleTimeoutMs }.keys.toList().forEach { abort(it) }
    }

    private fun sanitizeFileName(rawName: String, mime: String): String {
        val base = rawName.trim().substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("[^a-zA-Z0-9._\\-가-힣]"), "_")
            .trim('_')
        if (base.isNotBlank()) return base
        val ext = when (mime.lowercase()) {
            "image/png" -> ".png"
            "image/jpeg" -> ".jpg"
            "image/webp" -> ".webp"
            "image/gif" -> ".gif"
            "application/json" -> ".json"
            "application/zip" -> ".zip"
            else -> ""
        }
        return "risu_export_${nowMs()}$ext"
    }
}
