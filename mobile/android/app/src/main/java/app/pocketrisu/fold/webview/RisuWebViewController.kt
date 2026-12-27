package app.pocketrisu.fold.webview

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.pocketrisu.fold.BuildConfig
import app.pocketrisu.fold.data.BootPrefSnapshot
import app.pocketrisu.fold.model.ServerUrlValidator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Manages a persistent KeepAliveWebView owned by RisuViewModel.
 *
 * Key Rev2 upgrades:
 * - Preserves KeepAliveWebView.onWindowVisibilityChanged(View.VISIBLE) + onPause() keep-alive
 *   so Chromium never enters 60s Intensive Throttling on Samsung One UI.
 * - Origin-scoped `WebViewCompat.addDocumentStartJavaScript` + `addWebMessageListener` (zero
 *   global `@JavascriptInterface` exposure to untrusted origins).
 * - Subframe V3 plugin download channel (`assets/subframe_download.js`) for sandboxed iframes.
 * - Automatic WebView renderer crash recovery (`onRenderProcessGone` replaces dead WebView and
 *   bumps `webViewGeneration` so Compose re-attaches cleanly, with a 3-in-30s crash-loop guard).
 * - Dynamic multi-server switching, runtime microphone permission grant, and SPA overlay back hook.
 */
class RisuWebViewController(
    applicationContext: Context,
    initialBootPrefs: BootPrefSnapshot = BootPrefSnapshot(),
    private val bridgeCallbacks: RisuBridgeCallbacks,
    private val onPageStarted: (String) -> Unit,
    private val onProgressChanged: (progress: Int, canGoBack: Boolean, canGoForward: Boolean) -> Unit,
    private val onPageFinished: (url: String, title: String?, canGoBack: Boolean, canGoForward: Boolean) -> Unit,
    private val onPageError: (String) -> Unit,
    /** The page that owned the active turn is gone and can no longer report how it ended. */
    private val onDocumentLost: () -> Unit,
    private val onInfoToast: (String) -> Unit
) {

    private val appContext: Context = applicationContext.applicationContext
    private val contextWrapper = MutableContextWrapper(appContext)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val dispatcher = RisuMessageDispatcher(appContext, bridgeCallbacks)

    private val bridgeJs: String = loadAssetText("bridge.js")
    private val subframeDownloadJs: String = loadAssetText("subframe_download.js")

    private var onRequestFileChooser: ((acceptTypes: Array<String>, callback: ValueCallback<Array<Uri>>) -> Unit)? = null
    private var onRequestAudioPermission: ((onResult: (Boolean) -> Unit) -> Unit)? = null
    private var hasAudioPermissionProvider: (() -> Boolean)? = null

    private var defaultMobileUserAgent: String = ""
    private val desktopUserAgent =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36"

    private var hasLoadedInitialUrl: Boolean = false
    private var appliedDesktopMode: Boolean = initialBootPrefs.desktopModeEnabled
    private var appliedTextZoom: Int = initialBootPrefs.textZoomPercent.coerceIn(80, 140)
    private var keepAliveActiveState: Boolean = true
    private var activeServerUrl: String = initialBootPrefs.activeServerUrl
        .ifBlank { ServerUrlValidator.DEFAULT_RISU_URL }
    private var registeredOrigin: String? = null
    private var mainScriptHandler: ScriptHandler? = null
    private var subframeScriptHandler: ScriptHandler? = null
    @Volatile
    private var mainReplyProxy: JavaScriptReplyProxy? = null

    private var rendererDead: Boolean = false
    private val crashTimestampsMs = ArrayDeque<Long>()

    /** Set by a server switch until the new server commits a page and the old history is dropped. */
    private var historyClearPending: Boolean = false

    private var lastBackRequestId: Long = 0L
    private var activeBackRequestId: Long? = null

    private val _webViewGeneration = MutableStateFlow(0)
    val webViewGeneration: StateFlow<Int> = _webViewGeneration.asStateFlow()

    private companion object {
        const val BACK_HOOK_TIMEOUT_MS = 400L
        const val BACK_CONFIRM_DELAY_MS = 150L
    }

    private class KeepAliveWebView(context: Context) : WebView(context) {
        @Volatile
        var keepAliveActive: Boolean = true

        override fun onWindowVisibilityChanged(visibility: Int) {
            if (keepAliveActive && visibility != View.VISIBLE) {
                super.onWindowVisibilityChanged(View.VISIBLE)
            } else {
                super.onWindowVisibilityChanged(visibility)
            }
        }
    }

    private var keepAliveWebView: KeepAliveWebView = createAndConfigureWebView()

    val webView: WebView get() = keepAliveWebView

    private fun loadAssetText(assetName: String): String {
        return runCatching {
            appContext.assets.open(assetName).bufferedReader(Charsets.UTF_8).use { it.readText() }
        }.getOrDefault("")
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createAndConfigureWebView(): KeepAliveWebView {
        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        val instance = KeepAliveWebView(contextWrapper).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0D0F14"))
            isVerticalScrollBarEnabled = true
            isHorizontalScrollBarEnabled = false
            overScrollMode = WebView.OVER_SCROLL_NEVER
            keepAliveActive = keepAliveActiveState
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }

        if (defaultMobileUserAgent.isEmpty()) {
            defaultMobileUserAgent = instance.settings.userAgentString
        }

        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(instance, true)

        instance.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(false)
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = true
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            textZoom = appliedTextZoom
            userAgentString = if (appliedDesktopMode) desktopUserAgent else defaultMobileUserAgent
        }

        installSubframeDownloadBridge(instance)
        installMainOriginBridge(instance, activeServerUrl)

        instance.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase().orEmpty()
                if (scheme == "http" || scheme == "https" || scheme == "blob" || scheme == "data") {
                    return false
                }
                runCatching {
                    val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    contextWrapper.startActivity(intent)
                }
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!url.isNullOrBlank()) {
                    onPageStarted(url)
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                if (historyClearPending && isActiveOrigin(url)) {
                    historyClearPending = false
                    view?.clearHistory()
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                CookieManager.getInstance().flush()
                if (isActiveOrigin(url)) {
                    view?.evaluateJavascript(
                        "typeof window.__risuFoldRetryHooks==='function'&&window.__risuFoldRetryHooks()",
                        null
                    )
                }
                onPageFinished(
                    url ?: activeServerUrl,
                    view?.title,
                    canGoBack(view),
                    view?.canGoForward() ?: false
                )
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    val desc = error?.description?.toString().orEmpty()
                    if (desc.contains("ERR_ABORTED", ignoreCase = true) ||
                        desc.contains("ERR_CACHE_MISS", ignoreCase = true)
                    ) {
                        return
                    }
                    onPageError(desc.ifBlank { "네트워크 연결을 확인해주세요." })
                }
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                handleRendererCrash(view)
                return true
            }
        }

        instance.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                onProgressChanged(
                    newProgress,
                    canGoBack(view),
                    view?.canGoForward() ?: false
                )
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val reqOrigin = ServerUrlValidator.extractOrigin(request.origin?.toString().orEmpty())
                val allowedOrigin = ServerUrlValidator.extractOrigin(activeServerUrl)
                if (reqOrigin == null || allowedOrigin == null || !reqOrigin.equals(allowedOrigin, ignoreCase = true)) {
                    request.deny()
                    return
                }

                val resources = request.resources.toList()
                val wantsAudio = PermissionRequest.RESOURCE_AUDIO_CAPTURE in resources
                val immediate = resources.filter { it == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID }

                if (!wantsAudio) {
                    if (immediate.isNotEmpty()) request.grant(immediate.toTypedArray()) else request.deny()
                    return
                }

                val alreadyHasAudio = hasAudioPermissionProvider?.invoke() == true
                if (alreadyHasAudio) {
                    request.grant((immediate + PermissionRequest.RESOURCE_AUDIO_CAPTURE).distinct().toTypedArray())
                } else {
                    val requester = onRequestAudioPermission
                    if (requester == null) {
                        if (immediate.isNotEmpty()) request.grant(immediate.toTypedArray()) else request.deny()
                    } else {
                        requester { granted ->
                            mainHandler.post {
                                runCatching {
                                    if (granted) {
                                        request.grant((immediate + PermissionRequest.RESOURCE_AUDIO_CAPTURE).distinct().toTypedArray())
                                    } else if (immediate.isNotEmpty()) {
                                        request.grant(immediate.toTypedArray())
                                    } else {
                                        request.deny()
                                    }
                                }
                            }
                        }
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                if (filePathCallback == null) return false
                val handler = onRequestFileChooser
                if (handler == null) {
                    filePathCallback.onReceiveValue(null)
                    return false
                }
                handler(FilePickerMimeTypes.normalize(fileChooserParams?.acceptTypes), filePathCallback)
                return true
            }
        }

        instance.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            if (url.startsWith("blob:") || url.startsWith("data:")) {
                // Handled by main-frame bridge.js or subframe_download.js chunked streaming
                return@setDownloadListener
            }
            runCatching {
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
                val request = DownloadManager.Request(Uri.parse(url)).apply {
                    setMimeType(mimeType)
                    addRequestHeader("User-Agent", userAgent)
                    CookieManager.getInstance().getCookie(url)?.let { cookie ->
                        addRequestHeader("Cookie", cookie)
                    }
                    setTitle(fileName)
                    setDescription("RisuFold Rev2 다운로드")
                    setNotificationVisibility(
                        DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
                    )
                    setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
                }
                val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.enqueue(request)
                onInfoToast("다운로드 시작: $fileName")
            }.onFailure {
                onInfoToast("다운로드를 시작할 수 없습니다.")
            }
        }

        return instance
    }

    private fun installSubframeDownloadBridge(target: WebView) {
        if (subframeDownloadJs.isBlank()) return
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            runCatching {
                WebViewCompat.removeWebMessageListener(target, RisuMessageDispatcher.SUBFRAME_DOWNLOAD_CHANNEL)
            }
            WebViewCompat.addWebMessageListener(
                target,
                RisuMessageDispatcher.SUBFRAME_DOWNLOAD_CHANNEL,
                setOf("*")
            ) { _, message, sourceOrigin, isMainFrame, replyProxy ->
                // The rule must stay "*" because opaque origins cannot be listed, so filter here:
                // sandboxed plugin frames report "null"; other sites' iframes are refused.
                val source = sourceOrigin.toString()
                if (!isMainFrame && (source == "null" || isActiveOrigin(source))) {
                    dispatcher.dispatchSubframeDownloadMessage(message.data, replyOnMain(replyProxy))
                }
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            runCatching { subframeScriptHandler?.remove() }
            subframeScriptHandler = WebViewCompat.addDocumentStartJavaScript(
                target,
                subframeDownloadJs,
                setOf("*")
            )
        }
    }

    private fun installMainOriginBridge(target: WebView, serverUrl: String) {
        val origin = ServerUrlValidator.extractOrigin(serverUrl) ?: return
        if (bridgeJs.isBlank()) return
        registeredOrigin = origin

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            runCatching {
                WebViewCompat.removeWebMessageListener(target, RisuMessageDispatcher.MAIN_CHANNEL_NAME)
            }
            WebViewCompat.addWebMessageListener(
                target,
                RisuMessageDispatcher.MAIN_CHANNEL_NAME,
                setOf(origin)
            ) { _, message, sourceOrigin, isMainFrame, replyProxy ->
                if (isMainFrame && sourceOrigin.toString().equals(origin, ignoreCase = true)) {
                    mainReplyProxy = replyProxy
                    dispatcher.dispatchMainMessage(message.data, replyOnMain(replyProxy))
                }
            }
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            runCatching { mainScriptHandler?.remove() }
            mainScriptHandler = WebViewCompat.addDocumentStartJavaScript(
                target,
                bridgeJs,
                setOf(origin)
            )
        }
    }

    /** Only called from listeners that required WEB_MESSAGE_LISTENER, which also covers replies. */
    @SuppressLint("RequiresFeature")
    private fun replyOnMain(proxy: JavaScriptReplyProxy): (String) -> Unit = { reply ->
        mainHandler.post { runCatching { proxy.postMessage(reply) } }
    }

    /** Pushes the current native app settings/status envelope to the active top-level page. */
    @SuppressLint("RequiresFeature")
    fun pushAppStateEnvelope(envelopeJson: String) {
        val proxy = mainReplyProxy ?: return
        mainHandler.post { runCatching { proxy.postMessage(envelopeJson) } }
    }

    private fun isActiveOrigin(url: String?): Boolean {
        val origin = ServerUrlValidator.extractOrigin(url.orEmpty()) ?: return false
        return origin == ServerUrlValidator.extractOrigin(activeServerUrl)
    }

    /** History entries from the previous server must stay unreachable until they are cleared. */
    private fun canGoBack(view: WebView?): Boolean = !historyClearPending && view?.canGoBack() == true

    private fun handleRendererCrash(deadView: WebView?) {
        rendererDead = true
        activeBackRequestId = null
        dispatcher.abortDownloads()
        onDocumentLost()
        val lastUrl = runCatching { deadView?.url }.getOrNull()
            ?.takeIf { !historyClearPending }
            ?.takeIf { it.startsWith("http://") || it.startsWith("https://") }
            ?: activeServerUrl

        runCatching {
            (deadView?.parent as? ViewGroup)?.removeView(deadView)
            deadView?.destroy()
        }

        val now = System.currentTimeMillis()
        while (crashTimestampsMs.isNotEmpty() && now - crashTimestampsMs.first() > 30_000L) {
            crashTimestampsMs.removeFirst()
        }
        crashTimestampsMs.addLast(now)

        if (crashTimestampsMs.size > 3) {
            onPageError("웹 렌더러가 반복 중단되었습니다. 아래 버튼으로 다시 연결해 주세요.")
            return
        }

        recreateWebViewAndLoad(lastUrl)
        onInfoToast("웹 렌더러가 일시 중단되어 자동으로 복구했습니다.")
    }

    private fun recreateWebViewAndLoad(urlToLoad: String) {
        rendererDead = false
        historyClearPending = false
        mainScriptHandler = null
        subframeScriptHandler = null
        mainReplyProxy = null
        keepAliveWebView = createAndConfigureWebView()
        _webViewGeneration.value = _webViewGeneration.value + 1
        hasLoadedInitialUrl = true
        keepAliveWebView.loadUrl(urlToLoad)
    }

    fun attachHost(
        activityContext: Context,
        hasAudioPermission: () -> Boolean,
        onRequestAudioPermission: ((Boolean) -> Unit) -> Unit,
        onRequestFileChooser: (acceptTypes: Array<String>, callback: ValueCallback<Array<Uri>>) -> Unit
    ) {
        contextWrapper.baseContext = activityContext
        this.hasAudioPermissionProvider = hasAudioPermission
        this.onRequestAudioPermission = onRequestAudioPermission
        this.onRequestFileChooser = onRequestFileChooser
    }

    fun detachHost() {
        this.onRequestFileChooser = null
        this.onRequestAudioPermission = null
        this.hasAudioPermissionProvider = null
        contextWrapper.baseContext = appContext
        runCatching { (keepAliveWebView.parent as? ViewGroup)?.removeView(keepAliveWebView) }
    }

    fun prepareForAttach(): WebView {
        if (rendererDead) {
            recreateWebViewAndLoad(activeServerUrl)
        }
        (keepAliveWebView.parent as? ViewGroup)?.removeView(keepAliveWebView)
        return keepAliveWebView
    }

    /**
     * Starts loading the cached active server URL immediately during MainActivity.onCreate()
     * before Jetpack Compose and async DataStore finish initializing. Idempotent across
     * configuration changes (fold/unfold, rotation).
     */
    fun preloadFromBootCache() {
        if (hasLoadedInitialUrl || rendererDead) return
        hasLoadedInitialUrl = true
        keepAliveWebView.loadUrl(activeServerUrl)
    }

    fun applyPreferencesAndEnsureLoaded(
        serverUrl: String,
        desktopModeEnabled: Boolean,
        textZoomPercent: Int
    ) {
        val normalizedTarget = serverUrl.ifBlank { ServerUrlValidator.DEFAULT_RISU_URL }
        val targetOrigin = ServerUrlValidator.extractOrigin(normalizedTarget)
        val serverChanged = !normalizedTarget.equals(activeServerUrl, ignoreCase = true)

        val zoom = textZoomPercent.coerceIn(80, 140)
        if (zoom != appliedTextZoom) {
            appliedTextZoom = zoom
            keepAliveWebView.settings.textZoom = zoom
        }

        if (serverChanged || targetOrigin != registeredOrigin) {
            activeServerUrl = normalizedTarget
            installMainOriginBridge(keepAliveWebView, activeServerUrl)
        }

        if (!hasLoadedInitialUrl) {
            appliedDesktopMode = desktopModeEnabled
            keepAliveWebView.settings.userAgentString =
                if (desktopModeEnabled) desktopUserAgent else defaultMobileUserAgent
            hasLoadedInitialUrl = true
            keepAliveWebView.loadUrl(activeServerUrl)
            return
        }

        if (serverChanged) {
            mainReplyProxy = null
            onDocumentLost()
            appliedDesktopMode = desktopModeEnabled
            keepAliveWebView.settings.userAgentString =
                if (desktopModeEnabled) desktopUserAgent else defaultMobileUserAgent
            if (rendererDead) {
                recreateWebViewAndLoad(activeServerUrl)
            } else {
                historyClearPending = true
                keepAliveWebView.loadUrl(activeServerUrl)
            }
            return
        }

        if (desktopModeEnabled != appliedDesktopMode) {
            appliedDesktopMode = desktopModeEnabled
            keepAliveWebView.settings.userAgentString =
                if (desktopModeEnabled) desktopUserAgent else defaultMobileUserAgent
            keepAliveWebView.reload()
        }
    }

    fun setKeepAliveActive(enabled: Boolean) {
        keepAliveActiveState = enabled
        keepAliveWebView.keepAliveActive = enabled
    }

    fun keepAliveInBackground(keepAliveEnabled: Boolean) {
        keepAliveActiveState = keepAliveEnabled
        keepAliveWebView.keepAliveActive = keepAliveEnabled
        if (rendererDead) return
        if (keepAliveEnabled) {
            keepAliveWebView.onResume()
            keepAliveWebView.resumeTimers()
        } else {
            keepAliveWebView.onPause()
        }
    }

    fun resumeForeground() {
        if (rendererDead) return
        keepAliveWebView.onResume()
        keepAliveWebView.resumeTimers()
    }

    /**
     * Tries to close the topmost in-page PocketRisu modal first via JS hook, then falls back to
     * `webView.goBack()`, then invokes `onUnhandled` (exit prompt).
     *
     * Each press gets an ID and is settled exactly once. The page also receives the deadline, so a
     * hook that was stuck behind a busy renderer does nothing after the native fallback already ran.
     */
    fun handleBackPress(onUnhandled: () -> Unit) {
        if (rendererDead) {
            onUnhandled()
            return
        }
        if (activeBackRequestId != null) return
        val requestId = ++lastBackRequestId
        activeBackRequestId = requestId

        fun settle(handled: Boolean) {
            if (activeBackRequestId != requestId) return
            activeBackRequestId = null
            if (!handled && !goBack()) onUnhandled()
        }

        val fallback = Runnable { settle(handled = false) }
        mainHandler.postDelayed(fallback, BACK_HOOK_TIMEOUT_MS)
        val deadlineMs = System.currentTimeMillis() + BACK_HOOK_TIMEOUT_MS
        evaluateBackHook("__risuFoldTryCloseOverlay", "$requestId,$deadlineMs") { result ->
            mainHandler.removeCallbacks(fallback)
            when {
                activeBackRequestId != requestId -> Unit
                result != "\"pending\"" -> settle(handled = result == "true")
                else -> {
                    // Escape or a close button was triggered; give the page time to render the result
                    mainHandler.postDelayed({
                        evaluateBackHook("__risuFoldConfirmOverlayClosed", "$requestId") { closed ->
                            settle(handled = closed == "true")
                        }
                    }, BACK_CONFIRM_DELAY_MS)
                    // The press already reached the page, so a silent renderer must not trigger goBack()
                    mainHandler.postDelayed({ settle(handled = true) }, BACK_CONFIRM_DELAY_MS + BACK_HOOK_TIMEOUT_MS)
                }
            }
        }
    }

    private fun evaluateBackHook(function: String, args: String, onResult: (String?) -> Unit) {
        keepAliveWebView.evaluateJavascript(
            "(function(){try{return typeof window.$function==='function'&&window.$function($args)}catch(e){return false}})()",
            onResult
        )
    }

    fun goBack(): Boolean {
        if (rendererDead) return false
        return if (canGoBack(keepAliveWebView)) {
            keepAliveWebView.goBack()
            true
        } else {
            false
        }
    }

    fun goForward() {
        if (!rendererDead && keepAliveWebView.canGoForward()) {
            keepAliveWebView.goForward()
        }
    }

    fun recoverOrReload() {
        crashTimestampsMs.clear()
        if (rendererDead) {
            recreateWebViewAndLoad(activeServerUrl)
        } else {
            keepAliveWebView.reload()
        }
    }

    fun reload() {
        recoverOrReload()
    }

    fun loadHome() {
        hasLoadedInitialUrl = true
        if (rendererDead) {
            recreateWebViewAndLoad(activeServerUrl)
        } else {
            keepAliveWebView.loadUrl(activeServerUrl)
        }
    }

    fun clearCacheAndReload() {
        if (rendererDead) {
            recreateWebViewAndLoad(activeServerUrl)
            return
        }
        keepAliveWebView.clearCache(true)
        keepAliveWebView.reload()
    }

    fun destroy() {
        mainReplyProxy = null
        detachHost()
        dispatcher.cleanup()
        CookieManager.getInstance().flush()
        runCatching {
            keepAliveWebView.stopLoading()
            keepAliveWebView.destroy()
        }
    }
}
