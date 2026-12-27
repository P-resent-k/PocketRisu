package app.pocketrisu.fold.viewmodel

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.pocketrisu.fold.BuildConfig
import app.pocketrisu.fold.R
import app.pocketrisu.fold.data.BootPrefSnapshot
import app.pocketrisu.fold.data.RisuPreferencesRepository
import app.pocketrisu.fold.model.GenerationStage
import app.pocketrisu.fold.model.LiveNotificationTemplate
import app.pocketrisu.fold.model.ReplyAlertItem
import app.pocketrisu.fold.model.RisuUiState
import app.pocketrisu.fold.model.RisuUserPreferences
import app.pocketrisu.fold.model.ServerProfile
import app.pocketrisu.fold.model.ServerUrlValidator
import app.pocketrisu.fold.model.SessionLiveStatus
import app.pocketrisu.fold.notification.LiveNotificationContent
import app.pocketrisu.fold.notification.NowBarLiveNotifier
import app.pocketrisu.fold.service.KeepAliveForegroundService
import app.pocketrisu.fold.webview.RisuBridgeCallbacks
import app.pocketrisu.fold.webview.RisuWebViewController
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap

class RisuViewModel(application: Application) : AndroidViewModel(application), RisuBridgeCallbacks {

    private val appContext = application.applicationContext
    private val preferencesRepository = RisuPreferencesRepository(appContext)
    private val initialBootPrefs: BootPrefSnapshot = preferencesRepository.readBootCache()
    val notifier = NowBarLiveNotifier(appContext)

    private var _webController: RisuWebViewController? = null
    val webController: RisuWebViewController
        get() = _webController ?: RisuWebViewController(
            applicationContext = appContext,
            initialBootPrefs = initialBootPrefs,
            bridgeCallbacks = this,
            onPageStarted = ::onPageStarted,
            onProgressChanged = ::onProgressChanged,
            onPageFinished = ::onPageFinished,
            onPageError = ::onPageError,
            onDocumentLost = ::abandonActiveTurn,
            onInfoToast = { msg -> _toastEvents.tryEmit(msg) }
        ).also { _webController = it }

    /** Unlike [webController], never creates one: onCleared() may already have destroyed it. */
    fun detachWebHost() {
        _webController?.detachHost()
    }

    private val _uiState = MutableStateFlow(
        RisuUiState(
            preferences = RisuUserPreferences(
                activeServerUrl = initialBootPrefs.activeServerUrl,
                desktopModeEnabled = initialBootPrefs.desktopModeEnabled,
                textZoomPercent = initialBootPrefs.textZoomPercent
            ),
            hasNotificationPermission = notifier.hasNotificationPermission(),
            hasAudioPermission = notifier.hasAudioPermission(),
            isBatteryOptimizationIgnored = notifier.isBatteryOptimizationIgnored(),
            canPostPromotedNowBar = notifier.canPostPromotedNowBar(),
            isPromotedApiSupported = notifier.isPromotedApiSupported(),
            nowBarDiagnostics = notifier.inspectDiagnostics()
        )
    )
    val uiState: StateFlow<RisuUiState> = _uiState.asStateFlow()

    private val _toastEvents = MutableSharedFlow<String>(extraBufferCapacity = 6)
    val toastEvents: SharedFlow<String> = _toastEvents.asSharedFlow()

    private val avatarBytesByChar = ConcurrentHashMap<String, ByteArray>()

    private var elapsedTimerJob: Job? = null
    private var testPreviewJob: Job? = null
    private var lastAlertTimestampMs: Long = 0L
    private var lastAlertSignature: String = ""
    private var lastHudNotifPushMs: Long = 0L

    init {
        notifier.ensureChannels()

        viewModelScope.launch {
            preferencesRepository.ensureSchemaMigrated()
            preferencesRepository.preferencesFlow.collect { prefs ->
                preferencesRepository.syncBootCache(prefs)
                _uiState.update { current ->
                    val nextLiveStatus = when {
                        !prefs.keepAliveEnabled && current.liveStatus == SessionLiveStatus.CONNECTED ->
                            SessionLiveStatus.STANDBY
                        prefs.keepAliveEnabled && current.liveStatus == SessionLiveStatus.STANDBY ->
                            SessionLiveStatus.CONNECTED
                        else -> current.liveStatus
                    }
                    current.copy(
                        hasLoadedPreferences = true,
                        preferences = prefs,
                        liveStatus = nextLiveStatus
                    )
                }
                syncKeepAliveService(prefs)
            }
        }

        viewModelScope.launch {
            KeepAliveForegroundService.isRunning.collect { running ->
                _uiState.update { it.copy(isKeepAliveServiceRunning = running) }
            }
        }

        // The wake lock always mirrors the turn state, whichever path changed it
        viewModelScope.launch {
            _uiState.map { it.generationStage.isActiveTurn }.distinctUntilChanged().collect { active ->
                KeepAliveForegroundService.setGenerationActive(active)
            }
        }

        viewModelScope.launch {
            // drop(1): ignore a stop that an earlier Activity in this process already handled
            KeepAliveForegroundService.userStoppedFromNotification.drop(1).collect {
                // Update memory first so a late telemetry event cannot restart the service meanwhile
                _uiState.update { it.copy(preferences = it.preferences.copy(keepAliveEnabled = false)) }
                resetTurnState(SessionLiveStatus.STANDBY)
                preferencesRepository.setKeepAliveEnabled(false)
            }
        }

        viewModelScope.launch {
            delay(1800L)
            _uiState.update { it.copy(isInitialSplashVisible = false) }
        }

        // Keep PocketRisu's embedded RisuFold settings section in sync with live native state
        viewModelScope.launch {
            _uiState
                .map { buildAppStateEnvelope(it) }
                .distinctUntilChanged()
                .collect { envelope ->
                    _webController?.pushAppStateEnvelope(envelope)
                }
        }
    }

    fun refreshPermissionStates() {
        val hasNotif = notifier.hasNotificationPermission()
        val hasAudio = notifier.hasAudioPermission()
        val batteryIgnored = notifier.isBatteryOptimizationIgnored()
        val canPromoted = notifier.canPostPromotedNowBar()
        val diagnostics = notifier.inspectDiagnostics(_uiState.value.preferences.liveTemplate)
        _uiState.update {
            it.copy(
                hasNotificationPermission = hasNotif,
                hasAudioPermission = hasAudio,
                isBatteryOptimizationIgnored = batteryIgnored,
                canPostPromotedNowBar = canPromoted,
                isPromotedApiSupported = notifier.isPromotedApiSupported(),
                nowBarDiagnostics = diagnostics
            )
        }
        val state = _uiState.value
        if (state.hasLoadedPreferences && hasNotif && state.preferences.keepAliveEnabled) {
            syncKeepAliveService(state.preferences)
        }
    }

    fun onAppBackgroundChanged(inBackground: Boolean) {
        _uiState.update { state ->
            val clearCompleted = !inBackground &&
                (state.liveStatus == SessionLiveStatus.REPLY_ARRIVED ||
                    state.generationStage == GenerationStage.COMPLETED)
            val resetStatus = if (clearCompleted) {
                if (state.preferences.keepAliveEnabled) SessionLiveStatus.CONNECTED else SessionLiveStatus.STANDBY
            } else {
                state.liveStatus
            }
            val resetStage = if (clearCompleted) GenerationStage.IDLE else state.generationStage
            state.copy(
                isAppInBackground = inBackground,
                unreadReplyCount = if (!inBackground) 0 else state.unreadReplyCount,
                liveStatus = resetStatus,
                generationStage = resetStage
            )
        }

        val current = _uiState.value
        if (current.preferences.keepAliveEnabled && current.hasNotificationPermission) {
            publishLiveStatus(
                status = current.liveStatus,
                stage = current.generationStage,
                characterName = current.activeStreamCharacter,
                progress = current.computedStageProgress,
                auxCompleted = current.auxCompletedCount,
                auxTotal = current.auxTotalCount,
                promotedEnabled = current.preferences.nowBarLiveEnabled
            )
        }
    }

    fun onReturnedFromNotification() {
        _uiState.update { state ->
            val nextStatus = if (state.generationStage.isActiveTurn) {
                SessionLiveStatus.GENERATING
            } else if (state.preferences.keepAliveEnabled) {
                SessionLiveStatus.CONNECTED
            } else {
                SessionLiveStatus.STANDBY
            }
            val nextStage = if (state.generationStage == GenerationStage.COMPLETED) {
                GenerationStage.IDLE
            } else {
                state.generationStage
            }
            state.copy(
                unreadReplyCount = 0,
                liveStatus = nextStatus,
                generationStage = nextStage
            )
        }
        val current = _uiState.value
        if (current.isKeepAliveServiceRunning) {
            publishLiveStatus(
                status = current.liveStatus,
                stage = current.generationStage,
                characterName = current.activeStreamCharacter,
                progress = current.computedStageProgress,
                auxCompleted = current.auxCompletedCount,
                auxTotal = current.auxTotalCount,
                promotedEnabled = current.preferences.nowBarLiveEnabled
            )
        }
    }

    // --- WebView Page State Updates ---

    fun onPageStarted(url: String) {
        // Leaving the server's origin also leaves the bridge, so nothing would ever end the turn
        val serverOrigin = ServerUrlValidator.extractOrigin(_uiState.value.preferences.activeServerUrl)
        if (ServerUrlValidator.extractOrigin(url) != serverOrigin) abandonActiveTurn()
        _uiState.update {
            it.copy(
                currentUrl = url,
                isLoading = true,
                loadErrorMessage = null
            )
        }
    }

    fun onProgressChanged(progress: Int, canGoBack: Boolean, canGoForward: Boolean) {
        _uiState.update {
            it.copy(
                loadProgress = progress,
                isLoading = progress < 100,
                isInitialSplashVisible = if (progress >= 65) false else it.isInitialSplashVisible,
                canGoBack = canGoBack,
                canGoForward = canGoForward
            )
        }
    }

    fun onPageFinished(url: String, title: String?, canGoBack: Boolean, canGoForward: Boolean) {
        _uiState.update {
            it.copy(
                currentUrl = url,
                pageTitle = title?.takeIf { t -> t.isNotBlank() } ?: it.pageTitle,
                loadProgress = 100,
                isLoading = false,
                isInitialSplashVisible = false,
                canGoBack = canGoBack,
                canGoForward = canGoForward
            )
        }
    }

    fun onPageError(description: String) {
        abandonActiveTurn()
        _uiState.update {
            it.copy(
                isLoading = false,
                isInitialSplashVisible = false,
                loadErrorMessage = description,
                liveStatus = SessionLiveStatus.OFFLINE
            )
        }
    }

    fun onRetryRequested() {
        val keepAlive = _uiState.value.preferences.keepAliveEnabled
        _uiState.update {
            it.copy(
                loadErrorMessage = null,
                isLoading = true,
                liveStatus = if (keepAlive) SessionLiveStatus.CONNECTED else SessionLiveStatus.STANDBY
            )
        }
    }

    // --- Server Profiles ---

    fun addOrSwitchServer(name: String, rawUrl: String): String? {
        val validated = ServerUrlValidator.normalize(rawUrl, allowDebugLoopbackHttp = BuildConfig.DEBUG)
        val normalized = validated.getOrElse { err ->
            val msg = err.message ?: "서버 주소를 확인해 주세요."
            _toastEvents.tryEmit(msg)
            return msg
        }
        viewModelScope.launch {
            avatarBytesByChar.clear()
            preferencesRepository.addOrUpdateServerProfile(name, normalized)
            _uiState.update { it.copy(loadErrorMessage = null, isLoading = true) }
            _toastEvents.tryEmit("서버 전환: ${ServerUrlValidator.displayHost(normalized)}")
        }
        return null
    }

    fun selectServerProfile(profile: ServerProfile) {
        viewModelScope.launch {
            avatarBytesByChar.clear()
            preferencesRepository.setActiveServerUrl(profile.url)
            _uiState.update { it.copy(loadErrorMessage = null, isLoading = true) }
            _toastEvents.tryEmit("서버 전환: ${profile.name}")
        }
    }

    fun removeServerProfile(profileId: String) {
        viewModelScope.launch {
            preferencesRepository.removeServerProfile(profileId)
        }
    }

    // --- UI Controls ---

    fun setSettingsSheetOpen(open: Boolean) {
        _uiState.update { it.copy(isSettingsSheetOpen = open) }
        if (open) refreshPermissionStates()
    }

    fun setKeepAliveEnabled(enabled: Boolean) {
        viewModelScope.launch { preferencesRepository.setKeepAliveEnabled(enabled) }
    }

    fun setNowBarLiveEnabled(enabled: Boolean) {
        viewModelScope.launch { preferencesRepository.setNowBarLiveEnabled(enabled) }
    }

    fun setNowBarAvatarEnabled(enabled: Boolean) {
        viewModelScope.launch { preferencesRepository.setNowBarAvatarEnabled(enabled) }
    }

    fun setReplyAlertsEnabled(enabled: Boolean) {
        viewModelScope.launch { preferencesRepository.setReplyAlertsEnabled(enabled) }
    }

    fun setDesktopModeEnabled(enabled: Boolean) {
        viewModelScope.launch { preferencesRepository.setDesktopModeEnabled(enabled) }
    }

    fun setTextZoomPercent(zoom: Int) {
        viewModelScope.launch { preferencesRepository.setTextZoomPercent(zoom) }
    }

    fun setLiveTemplate(template: LiveNotificationTemplate) {
        viewModelScope.launch {
            preferencesRepository.setLiveTemplate(template)
            refreshDiagnosticsDelayed()
        }
    }

    fun resetNativePreferencesAndNotify() {
        viewModelScope.launch {
            avatarBytesByChar.clear()
            preferencesRepository.resetAllPreferences()
            _uiState.update {
                it.copy(
                    isRailExpanded = false,
                    isCoverSheetOpen = false,
                    recentAlerts = emptyList(),
                    unreadReplyCount = 0,
                    generationStage = GenerationStage.IDLE
                )
            }
            _toastEvents.tryEmit("앱 설정과 웹 캐시를 초기화했습니다.")
        }
    }

    fun triggerNowBarTestSimulation() {
        if (!_uiState.value.hasNotificationPermission) {
            _toastEvents.tryEmit("먼저 알림 권한을 허용해주세요.")
            return
        }
        testPreviewJob?.cancel()
        testPreviewJob = viewModelScope.launch {
            val charName = "PocketRisu 테스트"
            applyStageTransition(GenerationStage.BEFORE_REQUEST, charName, 0, 0)
            delay(900L)
            applyStageTransition(GenerationStage.REQUEST_STARTED, charName, 0, 0)
            delay(900L)
            applyStageTransition(GenerationStage.THINKING, charName, 0, 0)
            delay(1100L)
            applyStageTransition(GenerationStage.RESPONDING, charName, 0, 0)
            delay(1100L)
            applyStageTransition(GenerationStage.AUXILIARY_MODELS, charName, 0, 2)
            delay(900L)
            applyStageTransition(GenerationStage.AUXILIARY_MODELS, charName, 1, 2)
            delay(900L)
            recordAndDispatchTurnCompletion(
                title = charName,
                preview = "5단계(전처리→요청→사고→응답→보조모델 2/2) 처리가 완료되었습니다.",
                auxTotal = 2,
                forceHeadsUp = true
            )
        }
    }

    // --- RisuBridgeCallbacks ---

    override fun onBridgeReady() {
        viewModelScope.launch {
            // Sent exactly once per document, so any turn still active belongs to the previous one
            abandonActiveTurn()
            val keepAlive = _uiState.value.preferences.keepAliveEnabled
            if (_uiState.value.liveStatus == SessionLiveStatus.OFFLINE) {
                _uiState.update {
                    it.copy(liveStatus = if (keepAlive) SessionLiveStatus.CONNECTED else SessionLiveStatus.STANDBY)
                }
            }
            _webController?.pushAppStateEnvelope(buildAppStateEnvelope(_uiState.value))
        }
    }

    override fun onStageChanged(
        stageName: String,
        characterName: String,
        auxCompleted: Int,
        auxTotal: Int
    ) {
        viewModelScope.launch {
            val stage = runCatching { GenerationStage.valueOf(stageName) }.getOrNull() ?: return@launch
            val charLabel = characterName.ifBlank { _uiState.value.activeStreamCharacter ?: "RisuAI" }
            applyStageTransition(
                stage = stage,
                characterName = charLabel,
                auxCompleted = auxCompleted,
                auxTotal = auxTotal
            )
        }
    }

    override fun onHudTelemetry(
        stageName: String,
        characterName: String,
        roleLabel: String,
        thinkTokens: Int,
        outputTokens: Int,
        tokPerSec: String,
        auxCompleted: Int,
        auxTotal: Int,
        forceOverride: Boolean
    ) {
        viewModelScope.launch {
            val stage = runCatching { GenerationStage.valueOf(stageName) }.getOrNull() ?: return@launch
            val charLabel = characterName.ifBlank { _uiState.value.activeStreamCharacter ?: "RisuAI" }
            applyStageTransition(
                stage = stage,
                characterName = charLabel,
                auxCompleted = auxCompleted,
                auxTotal = auxTotal,
                thinkTokens = thinkTokens,
                outputTokens = outputTokens,
                tokPerSec = tokPerSec,
                hudRoleLabel = roleLabel,
                forceOverride = forceOverride
            )
        }
    }

    override fun onTurnCompleted(characterName: String, preview: String, auxTotal: Int) {
        viewModelScope.launch {
            stopElapsedTimer()
            val title = characterName.ifBlank { _uiState.value.activeStreamCharacter ?: "RisuAI" }
            val snippet = preview.ifBlank { appContext.getString(R.string.notif_default_reply_preview) }
            recordAndDispatchTurnCompletion(
                title = title,
                preview = snippet,
                auxTotal = auxTotal,
                forceHeadsUp = _uiState.value.isAppInBackground
            )
        }
    }

    override fun onTurnFailed(reason: String) {
        viewModelScope.launch {
            endTurnWithoutReply()
        }
    }

    override fun onCharacterAvatar(characterName: String, jpegBytes: ByteArray) {
        if (characterName.isBlank() || jpegBytes.isEmpty()) return
        avatarBytesByChar[characterName] = jpegBytes
        val state = _uiState.value
        if (state.preferences.nowBarAvatarEnabled &&
            state.preferences.keepAliveEnabled &&
            state.hasNotificationPermission &&
            state.generationStage.isActiveTurn &&
            state.activeStreamCharacter == characterName
        ) {
            viewModelScope.launch {
                publishLiveStatus(
                    status = state.liveStatus,
                    stage = state.generationStage,
                    characterName = characterName,
                    progress = state.computedStageProgress,
                    auxCompleted = state.auxCompletedCount,
                    auxTotal = state.auxTotalCount,
                    promotedEnabled = state.preferences.nowBarLiveEnabled
                )
            }
        }
    }

    override fun onWebNotification(title: String, body: String) {
        viewModelScope.launch {
            stopElapsedTimer()
            recordAndDispatchTurnCompletion(
                title = title.ifBlank { _uiState.value.activeStreamCharacter ?: "RisuAI" },
                preview = body.ifBlank { appContext.getString(R.string.notif_default_reply_preview) },
                auxTotal = _uiState.value.auxTotalCount,
                forceHeadsUp = true
            )
        }
    }

    override fun onBlobDownload(dataUrl: String, mimeType: String, fileName: String) {
        viewModelScope.launch(Dispatchers.IO) {
            val resultMessage = runCatching {
                val base64Part = dataUrl.substringAfter("base64,", "")
                require(base64Part.isNotEmpty()) { "Invalid export data" }
                val bytes = Base64.decode(base64Part, Base64.DEFAULT)
                val safeName = fileName.replace(Regex("[^a-zA-Z0-9._\\-가-힣]"), "_")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mimeType)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    }
                    val uri = appContext.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: error("Cannot create download entry")
                    appContext.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                } else {
                    val dir = appContext.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: appContext.filesDir
                    FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
                }
                "다운로드 완료: $safeName"
            }.getOrElse {
                "파일 저장에 실패했습니다."
            }
            _toastEvents.tryEmit(resultMessage)
        }
    }

    override fun onDownloadStatusMessage(message: String) {
        _toastEvents.tryEmit(message)
    }

    override fun onRequestAppState() {
        viewModelScope.launch {
            refreshPermissionStates()
            _webController?.pushAppStateEnvelope(buildAppStateEnvelope(_uiState.value))
        }
    }

    override fun onSetAppPreference(key: String, boolValue: Boolean?, intValue: Int?) {
        when (key) {
            "keepAliveEnabled" -> if (boolValue != null) setKeepAliveEnabled(boolValue)
            "nowBarLiveEnabled" -> if (boolValue != null) setNowBarLiveEnabled(boolValue)
            "nowBarAvatarEnabled" -> if (boolValue != null) setNowBarAvatarEnabled(boolValue)
            "replyAlertsEnabled" -> if (boolValue != null) setReplyAlertsEnabled(boolValue)
            "desktopModeEnabled" -> if (boolValue != null) setDesktopModeEnabled(boolValue)
            "textZoomPercent" -> if (intValue != null) setTextZoomPercent(intValue)
        }
    }

    override fun onOpenNativeSettings() {
        setSettingsSheetOpen(true)
    }

    override fun onTriggerNowBarTest() {
        triggerNowBarTestSimulation()
    }

    override fun onReloadRequested() {
        viewModelScope.launch(Dispatchers.Main.immediate) {
            _webController?.reload()
        }
    }

    private fun buildAppStateEnvelope(state: RisuUiState): String {
        val prefs = state.preferences
        val payload = JSONObject()
            .put("versionName", BuildConfig.VERSION_NAME)
            .put("activeServerUrl", prefs.activeServerUrl)
            .put("keepAliveEnabled", prefs.keepAliveEnabled)
            .put("nowBarLiveEnabled", prefs.nowBarLiveEnabled)
            .put("nowBarAvatarEnabled", prefs.nowBarAvatarEnabled)
            .put("replyAlertsEnabled", prefs.replyAlertsEnabled)
            .put("desktopModeEnabled", prefs.desktopModeEnabled)
            .put("textZoomPercent", prefs.textZoomPercent)
            .put("hasNotificationPermission", state.hasNotificationPermission)
            .put("canPostPromotedNowBar", state.canPostPromotedNowBar)
            .put("isBatteryOptimizationIgnored", state.isBatteryOptimizationIgnored)
            .put("isKeepAliveServiceRunning", state.isKeepAliveServiceRunning)
        return JSONObject()
            .put("type", "app-state")
            .put("state", payload)
            .toString()
    }

    // --- Internals ---

    /**
     * Ends a turn whose document is gone (reload, renderer crash, server switch, load failure).
     * The page that would have reported completion no longer exists, so do it here.
     */
    private fun abandonActiveTurn() {
        if (_uiState.value.generationStage.isActiveTurn) endTurnWithoutReply()
    }

    private fun endTurnWithoutReply() {
        val keepAlive = _uiState.value.preferences.keepAliveEnabled
        val status = if (keepAlive) SessionLiveStatus.CONNECTED else SessionLiveStatus.STANDBY
        resetTurnState(status)
        publishLiveStatus(status = status, promotedEnabled = _uiState.value.preferences.nowBarLiveEnabled)
    }

    private fun resetTurnState(status: SessionLiveStatus) {
        stopElapsedTimer()
        testPreviewJob?.cancel()
        _uiState.update {
            it.copy(
                liveStatus = status,
                generationStage = GenerationStage.IDLE,
                auxCompletedCount = 0,
                auxTotalCount = 0,
                liveThinkTokens = 0,
                liveOutputTokens = 0,
                liveTokPerSec = "",
                liveHudRoleLabel = "",
                activeStreamCharacter = null,
                streamElapsedSeconds = 0
            )
        }
    }

    private fun resolveAvatarBytes(characterName: String?): ByteArray? {
        if (!_uiState.value.preferences.nowBarAvatarEnabled) return null
        val key = characterName?.trim().orEmpty()
        if (key.isEmpty()) return null
        return avatarBytesByChar[key]
    }

    private fun resolveAvatarBitmap(characterName: String?): Bitmap? {
        return notifier.decodeCircularAvatar(resolveAvatarBytes(characterName))
    }

    private fun applyStageTransition(
        stage: GenerationStage,
        characterName: String,
        auxCompleted: Int,
        auxTotal: Int,
        thinkTokens: Int? = null,
        outputTokens: Int? = null,
        tokPerSec: String? = null,
        hudRoleLabel: String? = null,
        forceOverride: Boolean = false
    ) {
        val current = _uiState.value
        val wasActive = current.generationStage.isActiveTurn
        val roleChanged = hudRoleLabel != null &&
            hudRoleLabel != current.liveHudRoleLabel &&
            (stage == GenerationStage.BEFORE_REQUEST || stage == GenerationStage.AUXILIARY_MODELS)
        val stageChanged = stage != current.generationStage ||
            auxCompleted != current.auxCompletedCount ||
            auxTotal != current.auxTotalCount ||
            roleChanged

        if (!forceOverride && wasActive && stage.isActiveTurn && stage.stepIndex < current.generationStage.stepIndex) {
            return
        }

        val isFreshTurnOverride = forceOverride &&
            stage == GenerationStage.BEFORE_REQUEST &&
            current.generationStage.stepIndex > stage.stepIndex
        val resetMetrics = (!wasActive && stage.isActiveTurn) || isFreshTurnOverride
        val nextThink = when {
            thinkTokens != null -> thinkTokens
            resetMetrics -> 0
            else -> current.liveThinkTokens
        }
        val nextOutput = when {
            outputTokens != null -> outputTokens
            resetMetrics -> 0
            else -> current.liveOutputTokens
        }
        val nextSpeed = when {
            tokPerSec != null -> tokPerSec
            resetMetrics -> ""
            else -> current.liveTokPerSec
        }
        val nextRole = when {
            hudRoleLabel != null -> hudRoleLabel
            resetMetrics -> ""
            else -> current.liveHudRoleLabel
        }

        _uiState.update { state ->
            state.copy(
                liveStatus = if (stage.isActiveTurn) SessionLiveStatus.GENERATING else state.liveStatus,
                generationStage = stage,
                activeStreamCharacter = characterName,
                auxCompletedCount = auxCompleted,
                auxTotalCount = auxTotal,
                liveThinkTokens = nextThink,
                liveOutputTokens = nextOutput,
                liveTokPerSec = nextSpeed,
                liveHudRoleLabel = nextRole,
                streamElapsedSeconds = if (resetMetrics) 0 else state.streamElapsedSeconds
            )
        }

        if (stage.isActiveTurn && elapsedTimerJob == null) {
            startElapsedTimer()
        }

        val now = System.currentTimeMillis()
        val shouldPushNotif = stageChanged || forceOverride || (now - lastHudNotifPushMs >= 1200L)
        val updated = _uiState.value
        if (shouldPushNotif && updated.preferences.keepAliveEnabled && updated.hasNotificationPermission) {
            lastHudNotifPushMs = now
            publishLiveStatus(
                status = SessionLiveStatus.GENERATING,
                stage = stage,
                characterName = characterName,
                progress = updated.computedStageProgress,
                auxCompleted = auxCompleted,
                auxTotal = auxTotal,
                elapsedSeconds = updated.streamElapsedSeconds,
                promotedEnabled = updated.preferences.nowBarLiveEnabled,
                thinkTokens = nextThink,
                outputTokens = nextOutput,
                tokPerSec = nextSpeed,
                hudRoleLabel = nextRole
            )
        }
    }

    private fun startElapsedTimer() {
        elapsedTimerJob?.cancel()
        elapsedTimerJob = viewModelScope.launch {
            while (isActive) {
                delay(1000L)
                val current = _uiState.value
                if (!current.generationStage.isActiveTurn) break
                val nextSec = current.streamElapsedSeconds + 1
                _uiState.update { it.copy(streamElapsedSeconds = nextSec) }
                val now = System.currentTimeMillis()
                val shouldTickMetric = current.preferences.liveTemplate == LiveNotificationTemplate.METRIC_STYLE &&
                    nextSec % 3 == 0
                val shouldTickProgress = current.preferences.liveTemplate == LiveNotificationTemplate.PROGRESS_STYLE &&
                    nextSec % 5 == 0 &&
                    (now - lastHudNotifPushMs >= 4000L)
                if ((shouldTickMetric || shouldTickProgress) &&
                    current.preferences.keepAliveEnabled &&
                    current.hasNotificationPermission
                ) {
                    lastHudNotifPushMs = now
                    publishLiveStatus(
                        status = SessionLiveStatus.GENERATING,
                        stage = current.generationStage,
                        characterName = current.activeStreamCharacter,
                        progress = current.computedStageProgress,
                        auxCompleted = current.auxCompletedCount,
                        auxTotal = current.auxTotalCount,
                        elapsedSeconds = nextSec,
                        promotedEnabled = current.preferences.nowBarLiveEnabled
                    )
                }
            }
        }
    }

    private fun stopElapsedTimer() {
        elapsedTimerJob?.cancel()
        elapsedTimerJob = null
    }

    private fun recordAndDispatchTurnCompletion(
        title: String,
        preview: String,
        auxTotal: Int,
        forceHeadsUp: Boolean
    ) {
        val now = System.currentTimeMillis()
        val signature = "$title|${preview.take(80)}"
        if (signature == lastAlertSignature && (now - lastAlertTimestampMs) < 4000L) {
            return
        }
        lastAlertTimestampMs = now
        lastAlertSignature = signature

        val alertItem = ReplyAlertItem(
            id = now,
            title = title,
            preview = preview,
            timestampMs = now
        )

        val state = _uiState.value
        val inBg = state.isAppInBackground
        val nextStatus = if (inBg || forceHeadsUp) {
            SessionLiveStatus.REPLY_ARRIVED
        } else if (state.preferences.keepAliveEnabled) {
            SessionLiveStatus.CONNECTED
        } else {
            SessionLiveStatus.STANDBY
        }

        _uiState.update { current ->
            val updatedList = (listOf(alertItem) + current.recentAlerts).take(10)
            current.copy(
                liveStatus = nextStatus,
                generationStage = GenerationStage.COMPLETED,
                auxCompletedCount = auxTotal,
                auxTotalCount = auxTotal,
                liveThinkTokens = 0,
                liveOutputTokens = 0,
                liveTokPerSec = "",
                liveHudRoleLabel = "",
                activeStreamCharacter = title,
                streamElapsedSeconds = 0,
                recentAlerts = updatedList,
                unreadReplyCount = if (inBg) current.unreadReplyCount + 1 else current.unreadReplyCount
            )
        }

        val prefs = _uiState.value.preferences
        if (prefs.keepAliveEnabled && _uiState.value.hasNotificationPermission) {
            publishLiveStatus(
                status = nextStatus,
                stage = GenerationStage.COMPLETED,
                characterName = title,
                previewText = preview,
                progress = 100,
                auxCompleted = auxTotal,
                auxTotal = auxTotal,
                promotedEnabled = prefs.nowBarLiveEnabled
            )
        }

        if (forceHeadsUp && prefs.replyAlertsEnabled && _uiState.value.hasNotificationPermission) {
            notifier.postChatReplyNotification(
                title = title,
                preview = preview,
                avatarBitmap = resolveAvatarBitmap(title)
            )
        }
    }

    private fun publishLiveStatus(
        status: SessionLiveStatus,
        stage: GenerationStage = GenerationStage.IDLE,
        characterName: String? = null,
        previewText: String? = null,
        progress: Int = 0,
        auxCompleted: Int = 0,
        auxTotal: Int = 0,
        elapsedSeconds: Int = _uiState.value.streamElapsedSeconds,
        promotedEnabled: Boolean = true,
        thinkTokens: Int = _uiState.value.liveThinkTokens,
        outputTokens: Int = _uiState.value.liveOutputTokens,
        tokPerSec: String = _uiState.value.liveTokPerSec,
        hudRoleLabel: String = _uiState.value.liveHudRoleLabel
    ) {
        val state = _uiState.value
        // Before DataStore answers, preferences hold defaults that may contradict the user's choice
        if (!state.hasLoadedPreferences || !state.preferences.keepAliveEnabled) return
        if (!state.hasNotificationPermission) return

        KeepAliveForegroundService.publish(
            context = appContext,
            notifier = notifier,
            content = LiveNotificationContent(
                status = status,
                stage = stage,
                characterName = characterName,
                previewText = previewText,
                progress = progress,
                auxCompleted = auxCompleted,
                auxTotal = auxTotal,
                elapsedSeconds = elapsedSeconds,
                unreadCount = state.unreadReplyCount,
                promotedEnabled = promotedEnabled,
                template = state.preferences.liveTemplate,
                thinkTokens = thinkTokens,
                outputTokens = outputTokens,
                tokPerSec = tokPerSec,
                hudRoleLabel = hudRoleLabel,
                avatarBytes = resolveAvatarBytes(characterName)
            ),
            owner = this
        )
        refreshDiagnosticsDelayed()
    }

    private fun refreshDiagnosticsDelayed() {
        viewModelScope.launch {
            delay(350L)
            val diag = notifier.inspectDiagnostics(_uiState.value.preferences.liveTemplate)
            _uiState.update {
                it.copy(
                    canPostPromotedNowBar = diag.canPostPromoted,
                    nowBarDiagnostics = diag
                )
            }
        }
    }

    private fun syncKeepAliveService(prefs: RisuUserPreferences) {
        val hasNotif = notifier.hasNotificationPermission()
        if (prefs.keepAliveEnabled && hasNotif) {
            val state = _uiState.value
            val status = if (state.liveStatus == SessionLiveStatus.STANDBY) {
                SessionLiveStatus.CONNECTED
            } else {
                state.liveStatus
            }
            publishLiveStatus(
                status = status,
                stage = state.generationStage,
                characterName = state.activeStreamCharacter,
                progress = state.computedStageProgress,
                auxCompleted = state.auxCompletedCount,
                auxTotal = state.auxTotalCount,
                promotedEnabled = prefs.nowBarLiveEnabled
            )
        } else {
            KeepAliveForegroundService.stop(appContext, notifier)
        }
    }

    override fun onCleared() {
        stopElapsedTimer()
        testPreviewJob?.cancel()
        // The WebView dies here, so there is no stream left to keep alive
        KeepAliveForegroundService.stopIfOwnedBy(this, appContext, notifier)
        _webController?.destroy()
        _webController = null
        super.onCleared()
    }
}
