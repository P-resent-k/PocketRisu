package app.pocketrisu.fold.webview

/**
 * Converts HTML `<input accept>` tokens into MIME types that `ACTION_OPEN_DOCUMENT` understands.
 * PocketRisu passes extensions (`.json,.charx`), which the system picker would treat as MIME types
 * that match nothing, leaving every file greyed out.
 */
object FilePickerMimeTypes {
    private const val ANY = "*/*"
    private val mimePattern = Regex("[a-z0-9!#$&^_.+-]+/(\\*|[a-z0-9!#$&^_.+-]+)")

    private val byExtension = mapOf(
        "json" to "application/json",
        "png" to "image/png",
        "jpg" to "image/jpeg",
        "jpeg" to "image/jpeg",
        "webp" to "image/webp",
        "gif" to "image/gif",
        "bmp" to "image/bmp",
        "svg" to "image/svg+xml",
        "txt" to "text/plain",
        "html" to "text/html",
        "htm" to "text/html",
        "csv" to "text/csv",
        "pdf" to "application/pdf",
        "zip" to "application/zip",
        // Providers disagree on the exact audio subtype for these, so match the family.
        "mp3" to "audio/*",
        "wav" to "audio/*",
        "ogg" to "audio/*",
        "m4a" to "audio/*",
        "flac" to "audio/*",
        "mp4" to "video/mp4",
        "webm" to "video/webm"
    )

    /** Any token without a well-known MIME type (`.charx`, `.risum`, `.risup`, ...) widens to every file. */
    fun normalize(acceptTypes: Array<String>?): Array<String> {
        val resolved = acceptTypes.orEmpty()
            .flatMap { it.split(',') }
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
            .map { token ->
                if (mimePattern.matches(token)) token
                else byExtension[token.removePrefix(".")] ?: ANY
            }
            .distinct()
        return if (resolved.isEmpty() || ANY in resolved) arrayOf(ANY) else resolved.toTypedArray()
    }
}
