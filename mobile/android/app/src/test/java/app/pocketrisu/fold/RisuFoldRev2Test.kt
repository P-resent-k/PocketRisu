package app.pocketrisu.fold

import app.pocketrisu.fold.data.BootPrefCache
import app.pocketrisu.fold.data.BootPrefSnapshot
import app.pocketrisu.fold.data.BootPrefStore
import app.pocketrisu.fold.model.FoldDisplayMode
import app.pocketrisu.fold.model.GenerationStage
import app.pocketrisu.fold.model.RisuUiState
import app.pocketrisu.fold.model.ServerUrlValidator
import app.pocketrisu.fold.model.detectFoldDisplayMode
import app.pocketrisu.fold.webview.FilePickerMimeTypes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class RisuFoldRev2Test {

    @Test
    fun detectFoldDisplayMode_classifiesCoverAndUnfoldedAccurately() {
        assertEquals(FoldDisplayMode.COVER_16_10, detectFoldDisplayMode(384f, 820f))
        assertEquals(FoldDisplayMode.UNFOLDED_4_3, detectFoldDisplayMode(712f, 840f))
        assertEquals(FoldDisplayMode.COVER_16_10, detectFoldDisplayMode(0f, 800f))
    }

    @Test
    fun computedStageProgress_tracksDiscreteStagesAndAuxRatio() {
        assertEquals(0, RisuUiState(generationStage = GenerationStage.IDLE).computedStageProgress)
        assertEquals(14, RisuUiState(generationStage = GenerationStage.BEFORE_REQUEST).computedStageProgress)
        assertEquals(32, RisuUiState(generationStage = GenerationStage.REQUEST_STARTED).computedStageProgress)
        assertEquals(52, RisuUiState(generationStage = GenerationStage.THINKING).computedStageProgress)
        assertEquals(74, RisuUiState(generationStage = GenerationStage.RESPONDING).computedStageProgress)
        assertEquals(100, RisuUiState(generationStage = GenerationStage.COMPLETED).computedStageProgress)

        val aux0 = RisuUiState(
            generationStage = GenerationStage.AUXILIARY_MODELS,
            auxCompletedCount = 0,
            auxTotalCount = 2
        )
        assertEquals(82, aux0.computedStageProgress)
        assertEquals(89, aux0.copy(auxCompletedCount = 1).computedStageProgress)
        assertEquals(97, aux0.copy(auxCompletedCount = 2).computedStageProgress)
    }

    @Test
    fun generationStage_isActiveTurnMatchesFiveActiveStagesOnly() {
        assertFalse(GenerationStage.IDLE.isActiveTurn)
        assertTrue(GenerationStage.BEFORE_REQUEST.isActiveTurn)
        assertTrue(GenerationStage.REQUEST_STARTED.isActiveTurn)
        assertTrue(GenerationStage.THINKING.isActiveTurn)
        assertTrue(GenerationStage.RESPONDING.isActiveTurn)
        assertTrue(GenerationStage.AUXILIARY_MODELS.isActiveTurn)
        assertFalse(GenerationStage.COMPLETED.isActiveTurn)
    }

    @Test
    fun serverUrlValidator_enforcesHttpsAndDebugLoopbackOnly() {
        assertEquals(
            "https://risu.example.com",
            ServerUrlValidator.normalize("risu.example.com/", allowDebugLoopbackHttp = false).getOrThrow()
        )
        assertEquals(
            "https://example.com:8443/app",
            ServerUrlValidator.normalize("https://EXAMPLE.COM:8443/app/", allowDebugLoopbackHttp = false).getOrThrow()
        )
        assertTrue(
            ServerUrlValidator.normalize("http://192.168.0.10:6001", allowDebugLoopbackHttp = true).isFailure
        )
        assertTrue(
            ServerUrlValidator.normalize("http://localhost:6001", allowDebugLoopbackHttp = false).isFailure
        )
        assertEquals(
            "http://127.0.0.1:6001",
            ServerUrlValidator.normalize("http://127.0.0.1:6001/", allowDebugLoopbackHttp = true).getOrThrow()
        )
        assertTrue(
            ServerUrlValidator.normalize("https://user:pass@example.com", allowDebugLoopbackHttp = true).isFailure
        )
        assertEquals("https://risu.example.com", ServerUrlValidator.extractOrigin("https://risu.example.com/chat?a=1"))
        assertEquals("https://risu.example.com", ServerUrlValidator.extractOrigin("https://risu.example.com:443/"))
        assertEquals("http://localhost:6001", ServerUrlValidator.extractOrigin("http://localhost:6001/foo"))
        assertNull(ServerUrlValidator.extractOrigin("javascript:alert(1)"))
    }

    @Test
    fun serverUrlValidator_rejectsMalformedAndLookalikeAddresses() {
        for (raw in listOf("", "   ", "https://", "ftp://example.com", "http://example.com", "http://localhost.evil.com")) {
            assertTrue(raw, ServerUrlValidator.normalize(raw, allowDebugLoopbackHttp = true).isFailure)
        }
        // Opaque plugin frames and other sites must never compare equal to the active server
        assertNull(ServerUrlValidator.extractOrigin("null"))
        assertNull(ServerUrlValidator.extractOrigin("about:blank"))
        assertEquals(
            "https://risu.example.com.evil.com",
            ServerUrlValidator.extractOrigin("https://risu.example.com.evil.com/")
        )
        assertEquals("https://example.com:8443", ServerUrlValidator.extractOrigin("https://example.com:8443"))
    }

    @Test
    fun filePicker_convertsExtensionsToMimeTypes() {
        fun normalize(vararg accept: String) = FilePickerMimeTypes.normalize(arrayOf(*accept)).toList()

        assertEquals(listOf("application/json"), normalize(".json"))
        assertEquals(listOf("image/png", "image/jpeg"), normalize(".PNG", ".jpg", ".jpeg"))
        assertEquals(listOf("image/png", "application/json"), normalize(".png, .json"))
        assertEquals(listOf("image/*", "application/zip"), normalize("image/*", "application/zip"))
    }

    @Test
    fun filePicker_widensToAllFilesForUnknownOrEmptyTypes() {
        val any = listOf("*/*")
        assertEquals(any, FilePickerMimeTypes.normalize(null).toList())
        for (accept in listOf("", "*", "*/*", ".charx", ".risum", ".risup", ".json,.charx,.png", "json/")) {
            assertEquals(accept, any, FilePickerMimeTypes.normalize(arrayOf(accept)).toList())
        }
    }

    @Test
    fun bridgeAndSubframeAssets_containRequiredMarkers() {
        val assetsDir = listOf(
            File("src/main/assets"),
            File("app/src/main/assets")
        ).first { it.isDirectory }

        val bridgeJs = File(assetsDir, "bridge.js").readText()
        assertTrue(bridgeJs.contains("__risuFoldBridgeV7Installed"))
        assertTrue(bridgeJs.contains("RisuFoldChannel"))
        assertTrue(bridgeJs.contains("chat-process-stage-([0-4])"))
        assertTrue(bridgeJs.contains("mainGateUnlocked"))
        assertTrue(bridgeJs.contains("__risuFoldTryCloseOverlay"))
        assertTrue(bridgeJs.contains("trySendPortrait"))
        assertTrue(bridgeJs.contains("download-begin"))

        val subframeJs = File(assetsDir, "subframe_download.js").readText()
        assertTrue(subframeJs.contains("__risuFoldSubframeDownload"))
        assertTrue(subframeJs.contains("RisuSubframeDownload"))
        assertTrue(subframeJs.contains("download-chunk"))
    }

    @Test
    fun bootPrefCache_persistsValidSnapshotDeduplicatesWritesAndSanitizesBadValues() {
        var writes = 0
        val strings = mutableMapOf<String, String>()
        val booleans = mutableMapOf<String, Boolean>()
        val ints = mutableMapOf<String, Int>()
        val store = object : BootPrefStore {
            override fun getString(key: String): String? = strings[key]
            override fun getBoolean(key: String, defaultValue: Boolean): Boolean =
                booleans[key] ?: defaultValue
            override fun getInt(key: String, defaultValue: Int): Int = ints[key] ?: defaultValue
            override fun save(activeServerUrl: String, desktopModeEnabled: Boolean, textZoomPercent: Int) {
                writes++
                strings[BootPrefCache.KEY_ACTIVE_SERVER_URL] = activeServerUrl
                booleans[BootPrefCache.KEY_DESKTOP_MODE] = desktopModeEnabled
                ints[BootPrefCache.KEY_TEXT_ZOOM] = textZoomPercent
            }
        }

        val cache = BootPrefCache(store)
        assertEquals(
            BootPrefSnapshot(ServerUrlValidator.DEFAULT_RISU_URL, false, 100),
            cache.read()
        )

        val custom = BootPrefSnapshot("https://example.com:8443", true, 125)
        assertTrue(cache.writeIfChanged(custom))
        assertEquals(1, writes)
        // Identical write must be a no-op (zero redundant disk I/O on startup).
        assertFalse(cache.writeIfChanged(custom))
        assertEquals(1, writes)
        assertEquals(custom, cache.read())

        // Invalid URL and out-of-range zoom must be sanitized safely.
        strings[BootPrefCache.KEY_ACTIVE_SERVER_URL] = "javascript:alert(1)"
        ints[BootPrefCache.KEY_TEXT_ZOOM] = 999
        val sanitized = cache.read()
        assertEquals(ServerUrlValidator.DEFAULT_RISU_URL, sanitized.activeServerUrl)
        assertEquals(140, sanitized.textZoomPercent)
    }
}
