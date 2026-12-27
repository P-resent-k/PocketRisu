package app.pocketrisu.fold.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import app.pocketrisu.fold.model.LiveNotificationTemplate
import app.pocketrisu.fold.model.RisuUserPreferences
import app.pocketrisu.fold.model.ServerProfile
import app.pocketrisu.fold.model.ServerUrlValidator
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.UUID

private val Context.risuDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "risufold_rev2_preferences",
    corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() }
)

class RisuPreferencesRepository(private val context: Context) {

    companion object {
        private const val CURRENT_SCHEMA_VERSION = 3
    }

    private val bootPrefCache = BootPrefCache.fromContext(context)

    fun readBootCache(): BootPrefSnapshot = bootPrefCache.read()

    fun syncBootCache(prefs: RisuUserPreferences) {
        bootPrefCache.writeIfChanged(
            BootPrefSnapshot(
                activeServerUrl = prefs.activeServerUrl,
                desktopModeEnabled = prefs.desktopModeEnabled,
                textZoomPercent = prefs.textZoomPercent
            )
        )
    }

    private object Keys {
        val SCHEMA_VERSION = intPreferencesKey("schema_version")
        val ACTIVE_SERVER_URL = stringPreferencesKey("active_server_url")
        val SERVER_PROFILES_JSON = stringPreferencesKey("server_profiles_json")
        val KEEP_ALIVE = booleanPreferencesKey("keep_alive_enabled")
        val NOW_BAR_LIVE = booleanPreferencesKey("now_bar_live_enabled")
        val NOW_BAR_AVATAR = booleanPreferencesKey("now_bar_avatar_enabled")
        val REPLY_ALERTS = booleanPreferencesKey("reply_alerts_enabled")
        val DESKTOP_MODE = booleanPreferencesKey("desktop_mode_enabled")
        val RAIL_EXPANDED = booleanPreferencesKey("rail_expanded_on_unfold")
        val TEXT_ZOOM = intPreferencesKey("text_zoom_percent")
        val LIVE_TEMPLATE = stringPreferencesKey("live_notification_template")
        val HANDLE_ON_RIGHT = booleanPreferencesKey("handle_on_right_edge")
        val HANDLE_VERTICAL_FRACTION = floatPreferencesKey("handle_vertical_fraction")
    }

    val preferencesFlow: Flow<RisuUserPreferences> = context.risuDataStore.data
        .catch { error ->
            if (error is IOException) {
                emit(emptyPreferences())
            } else {
                emit(emptyPreferences())
            }
        }
        .map { prefs ->
            val templateName = runCatching { prefs[Keys.LIVE_TEMPLATE] }.getOrNull()
            val template = templateName
                ?.let { runCatching { LiveNotificationTemplate.valueOf(it) }.getOrNull() }
                ?: LiveNotificationTemplate.PROGRESS_STYLE

            val profiles = decodeProfiles(runCatching { prefs[Keys.SERVER_PROFILES_JSON] }.getOrNull())
            val activeUrl = runCatching { prefs[Keys.ACTIVE_SERVER_URL] }.getOrNull()
                ?.takeIf { it.isNotBlank() }
                ?: profiles.firstOrNull()?.url
                ?: ServerUrlValidator.DEFAULT_RISU_URL

            RisuUserPreferences(
                activeServerUrl = activeUrl,
                serverProfiles = profiles,
                keepAliveEnabled = runCatching { prefs[Keys.KEEP_ALIVE] }.getOrNull() ?: true,
                nowBarLiveEnabled = runCatching { prefs[Keys.NOW_BAR_LIVE] }.getOrNull() ?: true,
                nowBarAvatarEnabled = runCatching { prefs[Keys.NOW_BAR_AVATAR] }.getOrNull() ?: true,
                replyAlertsEnabled = runCatching { prefs[Keys.REPLY_ALERTS] }.getOrNull() ?: true,
                desktopModeEnabled = runCatching { prefs[Keys.DESKTOP_MODE] }.getOrNull() ?: false,
                railExpandedOnUnfold = runCatching { prefs[Keys.RAIL_EXPANDED] }.getOrNull() ?: false,
                textZoomPercent = (runCatching { prefs[Keys.TEXT_ZOOM] }.getOrNull() ?: 100).coerceIn(80, 140),
                liveTemplate = template,
                handleOnRightEdge = runCatching { prefs[Keys.HANDLE_ON_RIGHT] }.getOrNull() ?: false,
                handleVerticalFraction = (runCatching { prefs[Keys.HANDLE_VERTICAL_FRACTION] }.getOrNull() ?: 0.72f)
                    .coerceIn(0.14f, 0.88f)
            )
        }

    suspend fun ensureSchemaMigrated() {
        runCatching {
            context.risuDataStore.edit { prefs ->
                val storedVersion = runCatching { prefs[Keys.SCHEMA_VERSION] }.getOrNull() ?: 0
                if (storedVersion < CURRENT_SCHEMA_VERSION) {
                    val activeUrl = runCatching { prefs[Keys.ACTIVE_SERVER_URL] }.getOrNull()
                        ?.takeIf { it.isNotBlank() }
                        ?: ServerUrlValidator.DEFAULT_RISU_URL
                    val profiles = decodeProfiles(runCatching { prefs[Keys.SERVER_PROFILES_JSON] }.getOrNull())
                    val keepAlive = runCatching { prefs[Keys.KEEP_ALIVE] }.getOrNull() ?: true
                    val nowBar = runCatching { prefs[Keys.NOW_BAR_LIVE] }.getOrNull() ?: true
                    val avatar = runCatching { prefs[Keys.NOW_BAR_AVATAR] }.getOrNull() ?: true
                    val replyAlerts = runCatching { prefs[Keys.REPLY_ALERTS] }.getOrNull() ?: true
                    val desktopMode = runCatching { prefs[Keys.DESKTOP_MODE] }.getOrNull() ?: false
                    val zoom = (runCatching { prefs[Keys.TEXT_ZOOM] }.getOrNull() ?: 100).coerceIn(80, 140)
                    val template = runCatching { prefs[Keys.LIVE_TEMPLATE] }.getOrNull()
                        ?: LiveNotificationTemplate.PROGRESS_STYLE.name
                    val handleRight = runCatching { prefs[Keys.HANDLE_ON_RIGHT] }.getOrNull() ?: false
                    val handleFrac = (runCatching { prefs[Keys.HANDLE_VERTICAL_FRACTION] }.getOrNull() ?: 0.72f)
                        .coerceIn(0.14f, 0.88f)

                    prefs.clear()
                    prefs[Keys.SCHEMA_VERSION] = CURRENT_SCHEMA_VERSION
                    prefs[Keys.ACTIVE_SERVER_URL] = activeUrl
                    prefs[Keys.SERVER_PROFILES_JSON] = encodeProfiles(profiles)
                    prefs[Keys.KEEP_ALIVE] = keepAlive
                    prefs[Keys.NOW_BAR_LIVE] = nowBar
                    prefs[Keys.NOW_BAR_AVATAR] = avatar
                    prefs[Keys.REPLY_ALERTS] = replyAlerts
                    prefs[Keys.DESKTOP_MODE] = desktopMode
                    prefs[Keys.RAIL_EXPANDED] = false
                    prefs[Keys.TEXT_ZOOM] = zoom
                    prefs[Keys.LIVE_TEMPLATE] = template
                    prefs[Keys.HANDLE_ON_RIGHT] = handleRight
                    prefs[Keys.HANDLE_VERTICAL_FRACTION] = handleFrac
                }
            }
        }
    }

    suspend fun resetAllPreferences() {
        runCatching {
            context.risuDataStore.edit { prefs ->
                prefs.clear()
                prefs[Keys.SCHEMA_VERSION] = CURRENT_SCHEMA_VERSION
                prefs[Keys.ACTIVE_SERVER_URL] = ServerUrlValidator.DEFAULT_RISU_URL
                prefs[Keys.SERVER_PROFILES_JSON] = encodeProfiles(ServerUrlValidator.DEFAULT_PROFILES)
            }
            bootPrefCache.writeIfChanged(BootPrefSnapshot())
        }
    }

    suspend fun setActiveServerUrl(url: String) {
        context.risuDataStore.edit { prefs ->
            prefs[Keys.ACTIVE_SERVER_URL] = url
        }
        val current = bootPrefCache.read()
        bootPrefCache.writeIfChanged(current.copy(activeServerUrl = url))
    }

    suspend fun addOrUpdateServerProfile(name: String, normalizedUrl: String): ServerProfile {
        val cleanName = name.trim().ifBlank { ServerUrlValidator.displayHost(normalizedUrl) }
        var created = ServerProfile(
            id = UUID.randomUUID().toString(),
            name = cleanName,
            url = normalizedUrl
        )
        context.risuDataStore.edit { prefs ->
            val current = decodeProfiles(prefs[Keys.SERVER_PROFILES_JSON]).toMutableList()
            val existingIdx = current.indexOfFirst { it.url.equals(normalizedUrl, ignoreCase = true) }
            if (existingIdx >= 0) {
                created = current[existingIdx].copy(name = cleanName, url = normalizedUrl)
                current[existingIdx] = created
            } else {
                current.add(created)
            }
            prefs[Keys.SERVER_PROFILES_JSON] = encodeProfiles(current)
            prefs[Keys.ACTIVE_SERVER_URL] = normalizedUrl
        }
        val cached = bootPrefCache.read()
        bootPrefCache.writeIfChanged(cached.copy(activeServerUrl = normalizedUrl))
        return created
    }

    suspend fun removeServerProfile(profileId: String) {
        var nextActiveUrl: String? = null
        context.risuDataStore.edit { prefs ->
            val current = decodeProfiles(prefs[Keys.SERVER_PROFILES_JSON])
            if (current.size <= 1) return@edit
            val remaining = current.filterNot { it.id == profileId }.ifEmpty {
                ServerUrlValidator.DEFAULT_PROFILES
            }
            prefs[Keys.SERVER_PROFILES_JSON] = encodeProfiles(remaining)
            val active = prefs[Keys.ACTIVE_SERVER_URL]
            if (remaining.none { it.url.equals(active, ignoreCase = true) }) {
                nextActiveUrl = remaining.first().url
                prefs[Keys.ACTIVE_SERVER_URL] = remaining.first().url
            }
        }
        nextActiveUrl?.let { url ->
            val cached = bootPrefCache.read()
            bootPrefCache.writeIfChanged(cached.copy(activeServerUrl = url))
        }
    }

    suspend fun setKeepAliveEnabled(enabled: Boolean) {
        context.risuDataStore.edit { it[Keys.KEEP_ALIVE] = enabled }
    }

    suspend fun setNowBarLiveEnabled(enabled: Boolean) {
        context.risuDataStore.edit { it[Keys.NOW_BAR_LIVE] = enabled }
    }

    suspend fun setNowBarAvatarEnabled(enabled: Boolean) {
        context.risuDataStore.edit { it[Keys.NOW_BAR_AVATAR] = enabled }
    }

    suspend fun setReplyAlertsEnabled(enabled: Boolean) {
        context.risuDataStore.edit { it[Keys.REPLY_ALERTS] = enabled }
    }

    suspend fun setDesktopModeEnabled(enabled: Boolean) {
        context.risuDataStore.edit { it[Keys.DESKTOP_MODE] = enabled }
        val cached = bootPrefCache.read()
        bootPrefCache.writeIfChanged(cached.copy(desktopModeEnabled = enabled))
    }

    suspend fun setRailExpandedOnUnfold(expanded: Boolean) {
        context.risuDataStore.edit { it[Keys.RAIL_EXPANDED] = expanded }
    }

    suspend fun setTextZoomPercent(zoom: Int) {
        val clamped = zoom.coerceIn(80, 140)
        context.risuDataStore.edit { it[Keys.TEXT_ZOOM] = clamped }
        val cached = bootPrefCache.read()
        bootPrefCache.writeIfChanged(cached.copy(textZoomPercent = clamped))
    }

    suspend fun setLiveTemplate(template: LiveNotificationTemplate) {
        context.risuDataStore.edit { it[Keys.LIVE_TEMPLATE] = template.name }
    }

    suspend fun setHandleOnRightEdge(onRight: Boolean) {
        context.risuDataStore.edit { it[Keys.HANDLE_ON_RIGHT] = onRight }
    }

    suspend fun setHandleVerticalFraction(fraction: Float) {
        context.risuDataStore.edit {
            it[Keys.HANDLE_VERTICAL_FRACTION] = fraction.coerceIn(0.14f, 0.88f)
        }
    }

    private fun decodeProfiles(raw: String?): List<ServerProfile> {
        if (raw.isNullOrBlank()) return ServerUrlValidator.DEFAULT_PROFILES
        return runCatching {
            val arr = JSONArray(raw)
            val list = buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = obj.optString("id").trim()
                    val name = obj.optString("name").trim()
                    val url = obj.optString("url").trim()
                    if (id.isNotEmpty() && url.isNotEmpty()) {
                        add(ServerProfile(id = id, name = name.ifBlank { ServerUrlValidator.displayHost(url) }, url = url))
                    }
                }
            }
            list.ifEmpty { ServerUrlValidator.DEFAULT_PROFILES }
        }.getOrElse { ServerUrlValidator.DEFAULT_PROFILES }
    }

    private fun encodeProfiles(profiles: List<ServerProfile>): String {
        val arr = JSONArray()
        profiles.forEach { p ->
            arr.put(
                JSONObject().apply {
                    put("id", p.id)
                    put("name", p.name)
                    put("url", p.url)
                }
            )
        }
        return arr.toString()
    }
}
