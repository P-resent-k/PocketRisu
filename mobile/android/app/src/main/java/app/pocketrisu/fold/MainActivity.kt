package app.pocketrisu.fold

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.ValueCallback
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.pocketrisu.fold.model.detectFoldDisplayMode
import app.pocketrisu.fold.ui.components.CoverQuickMenuSheet
import app.pocketrisu.fold.ui.components.DarkGlassSplashOverlay
import app.pocketrisu.fold.ui.components.FoldFloatingGlassDock
import app.pocketrisu.fold.ui.components.FoldIconicEdgeHandle
import app.pocketrisu.fold.ui.components.LuminousTopProgressBar
import app.pocketrisu.fold.ui.components.OfflineErrorGlassOverlay
import app.pocketrisu.fold.ui.components.SettingsGlassSheet
import app.pocketrisu.fold.ui.theme.ObsidianCanvas
import app.pocketrisu.fold.ui.theme.RisuFoldTheme
import app.pocketrisu.fold.viewmodel.RisuViewModel
import app.pocketrisu.fold.webview.RisuWebViewController
import kotlin.math.roundToInt

class MainActivity : ComponentActivity() {

    companion object {
        const val EXTRA_FROM_NOTIFICATION = "extra_from_notification"
    }

    private val viewModel: RisuViewModel by viewModels()
    private val webController: RisuWebViewController get() = viewModel.webController

    private var pendingFileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingAudioPermissionCallback: ((Boolean) -> Unit)? = null

    private lateinit var notificationPermissionLauncher: ActivityResultLauncher<String>
    private lateinit var audioPermissionLauncher: ActivityResultLauncher<String>
    private lateinit var documentPickerLauncher: ActivityResultLauncher<Array<String>>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )

        notificationPermissionLauncher = registerForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) {
            viewModel.refreshPermissionStates()
        }

        audioPermissionLauncher = registerForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            viewModel.refreshPermissionStates()
            pendingAudioPermissionCallback?.invoke(granted)
            pendingAudioPermissionCallback = null
        }

        documentPickerLauncher = registerForActivityResult(
            ActivityResultContracts.OpenMultipleDocuments()
        ) { uris ->
            pendingFileChooserCallback?.onReceiveValue(
                if (uris.isNullOrEmpty()) null else uris.toTypedArray()
            )
            pendingFileChooserCallback = null
        }

        webController.attachHost(
            activityContext = this,
            hasAudioPermission = { viewModel.notifier.hasAudioPermission() },
            onRequestAudioPermission = { onResult ->
                pendingAudioPermissionCallback?.invoke(false)
                pendingAudioPermissionCallback = onResult
                runCatching {
                    audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }.onFailure {
                    pendingAudioPermissionCallback?.invoke(false)
                    pendingAudioPermissionCallback = null
                }
            },
            onRequestFileChooser = { acceptTypes, callback ->
                pendingFileChooserCallback?.onReceiveValue(null)
                pendingFileChooserCallback = callback
                runCatching {
                    documentPickerLauncher.launch(acceptTypes)
                }.onFailure {
                    pendingFileChooserCallback?.onReceiveValue(null)
                    pendingFileChooserCallback = null
                }
            }
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !viewModel.notifier.hasNotificationPermission()
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        setContent {
            RisuFoldTheme {
                RisuFoldRootScreen(
                    viewModel = viewModel,
                    webController = webController,
                    onRequestNotificationPermission = ::requestNotificationPermission,
                    onOpenNowBarSettings = ::openNowBarSettings,
                    onOpenDeveloperOptions = ::openDeveloperOptions,
                    onOpenBatterySettings = ::openBatterySettings,
                    onShowToast = { msg -> Toast.makeText(this, msg, Toast.LENGTH_SHORT).show() },
                    onFinishApp = { finish() }
                )
            }
        }

        // Start WebView navigation from synchronous boot cache right after the first frame
        // is scheduled so onCreate() does not block initial drawing (TotalTime) while still
        // bypassing async DataStore disk I/O. FGS startup remains gated on DataStore.
        window.decorView.post {
            if (!isDestroyed && !isFinishing) {
                webController.preloadFromBootCache()
            }
        }
    }

    override fun onStart() {
        super.onStart()
        viewModel.refreshPermissionStates()
        viewModel.onAppBackgroundChanged(inBackground = false)
        webController.resumeForeground()
    }

    override fun onResume() {
        super.onResume()
        viewModel.refreshPermissionStates()
        webController.resumeForeground()
    }

    override fun onPause() {
        super.onPause()
        // Keep WebView JS & fetch streams awake immediately on onPause (split-screen, pop-up, screen-off, app switch)
        webController.keepAliveInBackground(viewModel.uiState.value.preferences.keepAliveEnabled)
    }

    override fun onStop() {
        super.onStop()
        viewModel.onAppBackgroundChanged(inBackground = true)
        webController.keepAliveInBackground(viewModel.uiState.value.preferences.keepAliveEnabled)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(EXTRA_FROM_NOTIFICATION, false)) {
            viewModel.onReturnedFromNotification()
        }
    }

    override fun onDestroy() {
        pendingFileChooserCallback?.onReceiveValue(null)
        pendingFileChooserCallback = null
        pendingAudioPermissionCallback?.invoke(false)
        pendingAudioPermissionCallback = null
        viewModel.detachWebHost()
        super.onDestroy()
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            openNowBarSettings()
        }
    }

    private fun openNowBarSettings() {
        runCatching {
            startActivity(viewModel.notifier.createPromotedSettingsIntent())
        }.onFailure {
            Toast.makeText(this, "알림 설정 화면을 열 수 없습니다.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openDeveloperOptions() {
        runCatching {
            startActivity(viewModel.notifier.createDeveloperOptionsIntent())
        }.onFailure {
            Toast.makeText(this, "개발자 옵션 화면을 열 수 없습니다.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openBatterySettings() {
        runCatching {
            startActivity(viewModel.notifier.createBatteryOptimizationIntent())
        }.onFailure {
            Toast.makeText(this, "배터리 설정 화면을 열 수 없습니다.", Toast.LENGTH_SHORT).show()
        }
    }
}

@Composable
private fun RisuFoldRootScreen(
    viewModel: RisuViewModel,
    webController: RisuWebViewController,
    onRequestNotificationPermission: () -> Unit,
    onOpenNowBarSettings: () -> Unit,
    onOpenDeveloperOptions: () -> Unit,
    onOpenBatterySettings: () -> Unit,
    onShowToast: (String) -> Unit,
    onFinishApp: () -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val webViewGeneration by webController.webViewGeneration.collectAsStateWithLifecycle()
    var lastBackPressMs by remember { mutableLongStateOf(0L) }

    LaunchedEffect(
        uiState.hasLoadedPreferences,
        uiState.preferences.activeServerUrl,
        uiState.preferences.keepAliveEnabled,
        uiState.preferences.desktopModeEnabled,
        uiState.preferences.textZoomPercent
    ) {
        if (uiState.hasLoadedPreferences) {
            webController.setKeepAliveActive(uiState.preferences.keepAliveEnabled)
            webController.applyPreferencesAndEnsureLoaded(
                serverUrl = uiState.preferences.activeServerUrl,
                desktopModeEnabled = uiState.preferences.desktopModeEnabled,
                textZoomPercent = uiState.preferences.textZoomPercent
            )
        }
    }

    LaunchedEffect(Unit) {
        viewModel.toastEvents.collect { msg ->
            onShowToast(msg)
        }
    }

    BackHandler {
        when {
            uiState.isSettingsSheetOpen -> viewModel.setSettingsSheetOpen(false)
            uiState.isCoverSheetOpen -> viewModel.setCoverSheetOpen(false)
            uiState.isRailExpanded -> viewModel.setRailExpanded(false)
            else -> {
                webController.handleBackPress {
                    val now = System.currentTimeMillis()
                    if (now - lastBackPressMs < 2000L) {
                        onFinishApp()
                    } else {
                        lastBackPressMs = now
                        onShowToast("한 번 더 누르면 RisuFold Rev2를 종료합니다")
                    }
                }
            }
        }
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianCanvas)
    ) {
        val foldMode = detectFoldDisplayMode(
            widthDp = maxWidth.value,
            heightDp = maxHeight.value
        )
        val density = LocalDensity.current
        val containerHeightPx = with(density) { maxHeight.toPx() }
        val handleHeightPx = with(density) { 84.dp.toPx() }
        val handleTopOffsetPx = ((containerHeightPx - handleHeightPx) * uiState.preferences.handleVerticalFraction)
            .roundToInt()
            .coerceAtLeast(0)
        val onRightEdge = uiState.preferences.handleOnRightEdge

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(ObsidianCanvas)
                .imePadding()
        ) {
            // Re-mounts cleanly whenever onRenderProcessGone replaces a dead WebView instance
            key(webViewGeneration) {
                AndroidView(
                    factory = { webController.prepareForAttach() },
                    modifier = Modifier
                        .fillMaxSize()
                        .windowInsetsPadding(WindowInsets.systemBars)
                )
            }

            LuminousTopProgressBar(
                isLoading = uiState.isLoading,
                progress = uiState.loadProgress,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
            )

            androidx.compose.animation.AnimatedVisibility(
                visible = !uiState.isRailExpanded && !uiState.isCoverSheetOpen,
                enter = fadeIn(),
                exit = fadeOut(),
                modifier = Modifier
                    .align(if (onRightEdge) Alignment.TopEnd else Alignment.TopStart)
                    .offset { IntOffset(x = 0, y = handleTopOffsetPx) }
            ) {
                FoldIconicEdgeHandle(
                    uiState = uiState,
                    onRightEdge = onRightEdge,
                    containerHeightPx = containerHeightPx,
                    verticalFraction = uiState.preferences.handleVerticalFraction,
                    onVerticalFractionChange = viewModel::setHandleVerticalFraction,
                    onOpenDock = {
                        if (foldMode.isUnfolded) {
                            viewModel.setRailExpanded(true)
                        } else {
                            viewModel.setCoverSheetOpen(true)
                        }
                    }
                )
            }

            OfflineErrorGlassOverlay(
                errorMessage = uiState.loadErrorMessage,
                serverUrl = uiState.preferences.activeServerUrl,
                onRetry = {
                    viewModel.onRetryRequested()
                    webController.recoverOrReload()
                },
                onOpenSettings = {
                    viewModel.setSettingsSheetOpen(true)
                }
            )
        }

        if (foldMode.isUnfolded) {
            FoldFloatingGlassDock(
                visible = uiState.isRailExpanded,
                uiState = uiState,
                onRightEdge = onRightEdge,
                onDismiss = { viewModel.setRailExpanded(false) },
                onSwapEdge = { viewModel.setHandleOnRightEdge(!onRightEdge) },
                onBack = { webController.goBack() },
                onForward = { webController.goForward() },
                onReload = { webController.reload() },
                onHome = { webController.loadHome() },
                onToggleKeepAlive = viewModel::setKeepAliveEnabled,
                onToggleDesktopMode = viewModel::setDesktopModeEnabled,
                onOpenSettings = { viewModel.setSettingsSheetOpen(true) },
                onRequestNotificationPermission = onRequestNotificationPermission,
                onOpenNowBarSettings = onOpenNowBarSettings,
                onTestNowBar = viewModel::triggerNowBarTestSimulation,
                onClearAlerts = viewModel::clearRecentAlerts
            )
        }

        DarkGlassSplashOverlay(
            visible = uiState.isInitialSplashVisible,
            serverUrl = uiState.preferences.activeServerUrl
        )

        if (uiState.isCoverSheetOpen && !foldMode.isUnfolded) {
            CoverQuickMenuSheet(
                uiState = uiState,
                onDismiss = { viewModel.setCoverSheetOpen(false) },
                onBack = { webController.goBack() },
                onForward = { webController.goForward() },
                onReload = { webController.reload() },
                onHome = { webController.loadHome() },
                onToggleKeepAlive = viewModel::setKeepAliveEnabled,
                onOpenSettings = { viewModel.setSettingsSheetOpen(true) },
                onRequestNotificationPermission = onRequestNotificationPermission,
                onOpenNowBarSettings = onOpenNowBarSettings,
                onTestNowBar = viewModel::triggerNowBarTestSimulation,
                onClearAlerts = viewModel::clearRecentAlerts
            )
        }

        if (uiState.isSettingsSheetOpen) {
            SettingsGlassSheet(
                uiState = uiState,
                onDismiss = { viewModel.setSettingsSheetOpen(false) },
                onSelectServerProfile = { profile ->
                    viewModel.selectServerProfile(profile)
                    viewModel.setSettingsSheetOpen(false)
                },
                onAddServerProfile = { name, url ->
                    val err = viewModel.addOrSwitchServer(name, url)
                    if (err == null) viewModel.setSettingsSheetOpen(false)
                    err
                },
                onRemoveServerProfile = viewModel::removeServerProfile,
                onToggleKeepAlive = viewModel::setKeepAliveEnabled,
                onToggleNowBarLive = viewModel::setNowBarLiveEnabled,
                onToggleNowBarAvatar = viewModel::setNowBarAvatarEnabled,
                onToggleReplyAlerts = viewModel::setReplyAlertsEnabled,
                onToggleDesktopMode = viewModel::setDesktopModeEnabled,
                onChangeTextZoom = viewModel::setTextZoomPercent,
                onSelectLiveTemplate = viewModel::setLiveTemplate,
                onSelectHandleRightEdge = viewModel::setHandleOnRightEdge,
                onRequestNotificationPermission = onRequestNotificationPermission,
                onOpenNowBarSettings = onOpenNowBarSettings,
                onOpenDeveloperOptions = onOpenDeveloperOptions,
                onOpenBatterySettings = onOpenBatterySettings,
                onTestNowBar = viewModel::triggerNowBarTestSimulation,
                onResetCacheAndPrefs = {
                    viewModel.resetNativePreferencesAndNotify()
                    webController.clearCacheAndReload()
                    viewModel.setSettingsSheetOpen(false)
                }
            )
        }
    }
}
