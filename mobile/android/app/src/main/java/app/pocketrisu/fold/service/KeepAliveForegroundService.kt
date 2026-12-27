package app.pocketrisu.fold.service

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.annotation.MainThread
import app.pocketrisu.fold.notification.LiveNotificationContent
import app.pocketrisu.fold.notification.NowBarLiveNotifier
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Foreground service (`specialUse`) that keeps the WebView stream and 5-stage PocketRisu
 * Live Updates active across app switching and screen lock.
 *
 * The service only ever runs in the app's own process, next to the WebView it protects, so state is
 * shared through the companion object instead of being copied through Intents:
 * - [publish] is the single entry point for the live notification. `onStartCommand` renders the
 *   newest content, so a delayed start can never overwrite a newer update.
 * - [setGenerationActive] drives the PARTIAL_WAKE_LOCK, held only while a turn is generating.
 *
 * All companion functions must be called on the main thread.
 */
class KeepAliveForegroundService : Service() {

    companion object {
        private const val ACTION_START = "app.pocketrisu.fold.ACTION_START"
        const val ACTION_STOP_SERVICE = "app.pocketrisu.fold.ACTION_STOP_SERVICE"

        private const val GENERATION_LOCK_TIMEOUT_MS = 20L * 60L * 1000L

        private val _isRunning = MutableStateFlow(false)
        val isRunning: StateFlow<Boolean> = _isRunning.asStateFlow()

        private val _userStoppedFromNotification = MutableStateFlow(0L)
        val userStoppedFromNotification: StateFlow<Long> = _userStoppedFromNotification.asStateFlow()

        private val generationActive = MutableStateFlow(false)

        private val startGate = ServiceStartGate()
        private var latestContent = LiveNotificationContent()
        private var owner: Any? = null

        /**
         * Shows [content], starting the service if needed. If the system refuses a foreground start
         * (for example from the background), the notification is still posted without the service and
         * the next call tries to start it again.
         */
        @MainThread
        fun publish(
            context: Context,
            notifier: NowBarLiveNotifier,
            content: LiveNotificationContent,
            owner: Any
        ) {
            latestContent = content
            this.owner = owner
            when (startGate.onPublish()) {
                ServiceStartGate.PublishAction.NOTIFY -> notifier.postLiveNotification(content)
                ServiceStartGate.PublishAction.WAIT_FOR_START -> Unit
                ServiceStartGate.PublishAction.START -> {
                    val intent = Intent(context, KeepAliveForegroundService::class.java)
                        .setAction(ACTION_START)
                    val started = runCatching { context.startForegroundService(intent) }.getOrNull() != null
                    if (!started) {
                        startGate.onStartFailed()
                        notifier.postLiveNotification(content)
                    }
                }
            }
        }

        @MainThread
        fun setGenerationActive(active: Boolean) {
            generationActive.value = active
        }

        @MainThread
        fun stop(context: Context, notifier: NowBarLiveNotifier) {
            if (!startGate.onStopRequested()) return // onStartCommand stops it right after startForeground()
            _isRunning.value = false
            runCatching { context.stopService(Intent(context, KeepAliveForegroundService::class.java)) }
            notifier.cancelLiveNotification()
        }

        /** Stops the service unless a newer owner (a relaunched Activity) has already taken it over. */
        @MainThread
        fun stopIfOwnedBy(owner: Any, context: Context, notifier: NowBarLiveNotifier) {
            if (this.owner !== owner) return
            this.owner = null
            setGenerationActive(false)
            stop(context, notifier)
        }
    }

    private lateinit var notifier: NowBarLiveNotifier
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        notifier = NowBarLiveNotifier(applicationContext)
        notifier.ensureChannels()
        serviceScope.launch {
            generationActive.collect { active -> if (active) acquireWakeLock() else releaseWakeLock() }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP_SERVICE) {
            _userStoppedFromNotification.value = System.currentTimeMillis()
            if (startGate.onStopRequested()) stopSelfSafely()
            return START_NOT_STICKY
        }

        val content = latestContent
        val foregroundStarted = runCatching {
            val notification = notifier.buildLiveNotification(content)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    NowBarLiveNotifier.NOTIFICATION_ID_LIVE,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                )
            } else {
                startForeground(NowBarLiveNotifier.NOTIFICATION_ID_LIVE, notification)
            }
        }.isSuccess

        if (!foregroundStarted) {
            val stopWasRequested = startGate.onStartFailed()
            _isRunning.value = false
            releaseWakeLock()
            stopSelf()
            if (!stopWasRequested) notifier.postLiveNotification(content)
        } else if (startGate.onForegroundStarted()) {
            _isRunning.value = true
        } else {
            // stop() arrived while the start was in flight; now that startForeground() ran it is safe
            stopSelfSafely()
        }
        // The WebView dies with the process, so a restarted service would have nothing to keep alive
        return START_NOT_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        stopSelfSafely()
    }

    private fun acquireWakeLock() {
        runCatching {
            val lock = wakeLock ?: (getSystemService(Context.POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RisuFoldRev2::GenerationWakeLock")
                .apply { setReferenceCounted(false) }
                .also { wakeLock = it }
            lock.acquire(GENERATION_LOCK_TIMEOUT_MS)
        }
    }

    private fun releaseWakeLock() {
        wakeLock?.let { lock -> runCatching { if (lock.isHeld) lock.release() } }
        wakeLock = null
    }

    private fun stopSelfSafely() {
        startGate.onStopped()
        _isRunning.value = false
        releaseWakeLock()
        runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
        notifier.cancelLiveNotification()
        stopSelf()
    }

    override fun onDestroy() {
        serviceScope.cancel()
        releaseWakeLock()
        // A replacement start may already be in flight; its onStartCommand owns the state then
        if (startGate.onDestroyed()) _isRunning.value = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
