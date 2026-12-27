package app.pocketrisu.fold.data

import android.content.Context
import android.content.SharedPreferences
import app.pocketrisu.fold.model.ServerUrlValidator

data class BootPrefSnapshot(
    val activeServerUrl: String = ServerUrlValidator.DEFAULT_RISU_URL,
    val desktopModeEnabled: Boolean = false,
    val textZoomPercent: Int = 100
)

interface BootPrefStore {
    fun getString(key: String): String?
    fun getBoolean(key: String, defaultValue: Boolean): Boolean
    fun getInt(key: String, defaultValue: Int): Int
    fun save(activeServerUrl: String, desktopModeEnabled: Boolean, textZoomPercent: Int)
}

private class SharedPreferencesBootPrefStore(
    private val prefs: SharedPreferences
) : BootPrefStore {
    override fun getString(key: String): String? = prefs.getString(key, null)
    override fun getBoolean(key: String, defaultValue: Boolean): Boolean =
        prefs.getBoolean(key, defaultValue)
    override fun getInt(key: String, defaultValue: Int): Int = prefs.getInt(key, defaultValue)

    override fun save(activeServerUrl: String, desktopModeEnabled: Boolean, textZoomPercent: Int) {
        prefs.edit()
            .putString(BootPrefCache.KEY_ACTIVE_SERVER_URL, activeServerUrl)
            .putBoolean(BootPrefCache.KEY_DESKTOP_MODE, desktopModeEnabled)
            .putInt(BootPrefCache.KEY_TEXT_ZOOM, textZoomPercent)
            .apply()
    }
}

/**
 * Synchronous lightweight mirror of the 3 preferences needed to start WebView navigation
 * immediately in MainActivity.onCreate() without waiting for async DataStore disk I/O + Compose
 * recomposition. Foreground service startup remains strictly gated on DataStore
 * (`hasLoadedPreferences == true`).
 */
class BootPrefCache(private val store: BootPrefStore) {

    companion object {
        private const val PREFS_NAME = "risufold_boot_cache"
        internal const val KEY_ACTIVE_SERVER_URL = "active_server_url"
        internal const val KEY_DESKTOP_MODE = "desktop_mode_enabled"
        internal const val KEY_TEXT_ZOOM = "text_zoom_percent"

        fun fromContext(context: Context): BootPrefCache {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return BootPrefCache(SharedPreferencesBootPrefStore(prefs))
        }
    }

    @Volatile
    private var lastKnown: BootPrefSnapshot? = null

    fun read(): BootPrefSnapshot {
        val rawUrl = runCatching { store.getString(KEY_ACTIVE_SERVER_URL) }.getOrNull()?.trim().orEmpty()
        val safeUrl = if (rawUrl.isNotEmpty() && ServerUrlValidator.extractOrigin(rawUrl) != null) {
            rawUrl
        } else {
            ServerUrlValidator.DEFAULT_RISU_URL
        }
        val desktopMode = runCatching { store.getBoolean(KEY_DESKTOP_MODE, false) }.getOrDefault(false)
        val zoom = runCatching { store.getInt(KEY_TEXT_ZOOM, 100) }.getOrDefault(100).coerceIn(80, 140)
        return BootPrefSnapshot(
            activeServerUrl = safeUrl,
            desktopModeEnabled = desktopMode,
            textZoomPercent = zoom
        ).also { lastKnown = it }
    }

    /** Persists only when values actually changed to avoid redundant disk writes on startup. */
    fun writeIfChanged(snapshot: BootPrefSnapshot): Boolean {
        val safeUrl = snapshot.activeServerUrl.trim().takeIf {
            it.isNotEmpty() && ServerUrlValidator.extractOrigin(it) != null
        } ?: ServerUrlValidator.DEFAULT_RISU_URL
        val normalized = BootPrefSnapshot(
            activeServerUrl = safeUrl,
            desktopModeEnabled = snapshot.desktopModeEnabled,
            textZoomPercent = snapshot.textZoomPercent.coerceIn(80, 140)
        )
        if (lastKnown == normalized) return false
        runCatching {
            store.save(
                activeServerUrl = normalized.activeServerUrl,
                desktopModeEnabled = normalized.desktopModeEnabled,
                textZoomPercent = normalized.textZoomPercent
            )
            lastKnown = normalized
        }
        return true
    }
}
