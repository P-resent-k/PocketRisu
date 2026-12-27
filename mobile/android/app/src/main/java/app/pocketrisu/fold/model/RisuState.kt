package app.pocketrisu.fold.model

import java.net.URI

enum class FoldDisplayMode {
    COVER_16_10,
    UNFOLDED_4_3;

    val isUnfolded: Boolean get() = this == UNFOLDED_4_3
}

/**
 * Classifies the active window into Galaxy Z Fold cover (16:10) vs unfolded main (4:3) mode.
 * Uses container dimensions and aspect ratio so fold/unfold, rotation, and split-screen stay fluid.
 */
fun detectFoldDisplayMode(widthDp: Float, heightDp: Float): FoldDisplayMode {
    if (widthDp <= 0f || heightDp <= 0f) return FoldDisplayMode.COVER_16_10
    val aspectRatio = widthDp / heightDp
    return if (widthDp >= 580f && aspectRatio >= 0.70f) {
        FoldDisplayMode.UNFOLDED_4_3
    } else {
        FoldDisplayMode.COVER_16_10
    }
}

data class ServerProfile(
    val id: String,
    val name: String,
    val url: String
)

object ServerUrlValidator {
    const val DEFAULT_RISU_URL = "https://risu.example.com"

    val DEFAULT_PROFILES: List<ServerProfile> = listOf(
        ServerProfile(
            id = "default",
            name = "기본 서버",
            url = DEFAULT_RISU_URL
        )
    )

    /**
     * Normalizes a user-entered server URL.
     * - Remote hosts must use HTTPS.
     * - Plaintext HTTP is only permitted for loopback (`localhost`, `127.0.0.1`) in debug builds.
     * - Rejects embedded credentials, fragments, or malformed hosts.
     */
    fun normalize(raw: String, allowDebugLoopbackHttp: Boolean): Result<String> {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("서버 주소를 입력해 주세요."))
        }
        val withScheme = if ("://" in trimmed) trimmed else "https://$trimmed"
        val uri = runCatching { URI(withScheme) }.getOrNull()
            ?: return Result.failure(IllegalArgumentException("올바른 서버 주소 형식이 아닙니다."))

        val scheme = uri.scheme?.lowercase().orEmpty()
        val host = uri.host?.lowercase().orEmpty()
        if (host.isEmpty()) {
            return Result.failure(IllegalArgumentException("서버 호스트를 확인할 수 없습니다."))
        }
        if (!uri.userInfo.isNullOrEmpty()) {
            return Result.failure(IllegalArgumentException("주소 안에 아이디·비밀번호를 포함할 수 없습니다."))
        }
        if (scheme == "http") {
            val isLoopback = host == "localhost" || host == "127.0.0.1"
            if (!allowDebugLoopbackHttp || !isLoopback) {
                return Result.failure(
                    IllegalArgumentException("원격 서버는 https:// 주소만 지원합니다.")
                )
            }
        } else if (scheme != "https") {
            return Result.failure(IllegalArgumentException("https:// 주소만 사용할 수 있습니다."))
        }

        val portPart = if (uri.port != -1) ":${uri.port}" else ""
        val pathPart = uri.rawPath.orEmpty().trimEnd('/')
        val normalized = "$scheme://$host$portPart$pathPart"
        return Result.success(normalized)
    }

    /** Extracts exact `scheme://host[:port]` origin for WebViewCompat origin-scoping. */
    fun extractOrigin(url: String): String? {
        val uri = runCatching { URI(url.trim()) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        if (scheme != "https" && scheme != "http") return null
        val defaultPort = if (scheme == "https") 443 else 80
        val portPart = if (uri.port != -1 && uri.port != defaultPort) ":${uri.port}" else ""
        return "$scheme://$host$portPart"
    }

    fun displayHost(url: String): String {
        val uri = runCatching { URI(url.trim()) }.getOrNull() ?: return url
        val host = uri.host ?: return url
        val defaultPort = if (uri.scheme?.lowercase() == "https") 443 else 80
        return if (uri.port != -1 && uri.port != defaultPort) "$host:${uri.port}" else host
    }
}

enum class SessionLiveStatus {
    STANDBY,
    CONNECTED,
    GENERATING,
    REPLY_ARRIVED,
    OFFLINE
}

/**
 * Discrete 5-stage PocketRisu generation lifecycle:
 * 1. BEFORE_REQUEST   -> Lorebook / HypaMemory / Plugin beforeRequest
 * 2. REQUEST_STARTED  -> Main LLM request dispatched
 * 3. THINKING         -> Reasoning / <Thoughts> stream active
 * 4. RESPONDING       -> Visible assistant answer stream active
 * 5. AUXILIARY_MODELS -> Post-response auxiliary models (multiple sequential/parallel calls)
 */
enum class GenerationStage(
    val stepIndex: Int,
    val baseProgress: Int,
    val labelKo: String,
    val chipText: String
) {
    IDLE(0, 0, "대기 중", "연결됨"),
    BEFORE_REQUEST(1, 14, "요청 전 처리 중", "전처리"),
    REQUEST_STARTED(2, 32, "모델 요청 전송됨", "요청됨"),
    THINKING(3, 52, "사고(추론) 중", "사고 중"),
    RESPONDING(4, 74, "응답 출력 중", "응답 중"),
    AUXILIARY_MODELS(5, 88, "보조모델 처리 중", "보조모델"),
    COMPLETED(6, 100, "응답 완료", "완료");

    val isActiveTurn: Boolean
        get() = this == BEFORE_REQUEST ||
            this == REQUEST_STARTED ||
            this == THINKING ||
            this == RESPONDING ||
            this == AUXILIARY_MODELS
}

enum class LiveNotificationTemplate {
    PROGRESS_STYLE,
    METRIC_STYLE
}

data class NowBarDiagnostics(
    val apiLevel: Int = android.os.Build.VERSION.SDK_INT,
    val isPromotedApiSupported: Boolean = false,
    val isMetricStyleSupported: Boolean = false,
    val canPostPromoted: Boolean = false,
    val hasPromotableCharacteristics: Boolean = false,
    val isActuallyPromoted: Boolean = false
)

data class ReplyAlertItem(
    val id: Long,
    val title: String,
    val preview: String,
    val timestampMs: Long
)

data class RisuUserPreferences(
    val activeServerUrl: String = ServerUrlValidator.DEFAULT_RISU_URL,
    val serverProfiles: List<ServerProfile> = ServerUrlValidator.DEFAULT_PROFILES,
    val keepAliveEnabled: Boolean = true,
    val nowBarLiveEnabled: Boolean = true,
    val nowBarAvatarEnabled: Boolean = true,
    val replyAlertsEnabled: Boolean = true,
    val desktopModeEnabled: Boolean = false,
    val railExpandedOnUnfold: Boolean = false,
    val textZoomPercent: Int = 100,
    val liveTemplate: LiveNotificationTemplate = LiveNotificationTemplate.PROGRESS_STYLE,
    val handleOnRightEdge: Boolean = false,
    val handleVerticalFraction: Float = 0.72f
)

data class RisuUiState(
    val currentUrl: String = ServerUrlValidator.DEFAULT_RISU_URL,
    val pageTitle: String = "RisuAI",
    val loadProgress: Int = 0,
    val isInitialSplashVisible: Boolean = true,
    val isLoading: Boolean = true,
    val loadErrorMessage: String? = null,
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val isAppInBackground: Boolean = false,
    val liveStatus: SessionLiveStatus = SessionLiveStatus.CONNECTED,
    val generationStage: GenerationStage = GenerationStage.IDLE,
    val auxCompletedCount: Int = 0,
    val auxTotalCount: Int = 0,
    val liveThinkTokens: Int = 0,
    val liveOutputTokens: Int = 0,
    val liveTokPerSec: String = "",
    val liveHudRoleLabel: String = "",
    val activeStreamCharacter: String? = null,
    val streamElapsedSeconds: Int = 0,
    val isKeepAliveServiceRunning: Boolean = false,
    val hasNotificationPermission: Boolean = false,
    val hasAudioPermission: Boolean = false,
    val isBatteryOptimizationIgnored: Boolean = false,
    val canPostPromotedNowBar: Boolean = false,
    val isPromotedApiSupported: Boolean = false,
    val nowBarDiagnostics: NowBarDiagnostics = NowBarDiagnostics(),
    val isRailExpanded: Boolean = false,
    val isCoverSheetOpen: Boolean = false,
    val isSettingsSheetOpen: Boolean = false,
    val recentAlerts: List<ReplyAlertItem> = emptyList(),
    val unreadReplyCount: Int = 0,
    val hasLoadedPreferences: Boolean = false,
    val preferences: RisuUserPreferences = RisuUserPreferences()
) {
    val computedStageProgress: Int
        get() = when (generationStage) {
            GenerationStage.AUXILIARY_MODELS -> {
                if (auxTotalCount > 0) {
                    val ratio = auxCompletedCount.toFloat() / auxTotalCount.toFloat()
                    (82 + (ratio * 15f).toInt()).coerceIn(82, 97)
                } else {
                    generationStage.baseProgress
                }
            }
            else -> generationStage.baseProgress
        }

    companion object {
        const val DEFAULT_RISU_URL = ServerUrlValidator.DEFAULT_RISU_URL
    }
}
