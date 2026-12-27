package app.pocketrisu.fold.service

/**
 * Tracks the gap between `startForegroundService()` and `startForeground()`.
 *
 * Android crashes the app if a service is stopped inside that gap, so a stop request made there is
 * remembered and carried out once `startForeground()` has run. Main thread only.
 */
internal class ServiceStartGate {
    enum class PublishAction { START, WAIT_FOR_START, NOTIFY }

    private enum class Phase { STOPPED, STARTING, RUNNING }

    private var phase = Phase.STOPPED
    private var stopPending = false

    fun onPublish(): PublishAction = when (phase) {
        Phase.RUNNING -> PublishAction.NOTIFY
        Phase.STARTING -> {
            stopPending = false
            PublishAction.WAIT_FOR_START
        }
        Phase.STOPPED -> {
            phase = Phase.STARTING
            PublishAction.START
        }
    }

    /** Returns true if the service may be stopped now, false if the stop was deferred. */
    fun onStopRequested(): Boolean {
        if (phase == Phase.STARTING) {
            stopPending = true
            return false
        }
        phase = Phase.STOPPED
        return true
    }

    /** Returns true to keep running, false if a stop was requested meanwhile. */
    fun onForegroundStarted(): Boolean {
        val keepRunning = !stopPending
        stopPending = false
        phase = if (keepRunning) Phase.RUNNING else Phase.STOPPED
        return keepRunning
    }

    /** Returns true if a stop had been requested while starting. */
    fun onStartFailed(): Boolean {
        val stopWasRequested = stopPending
        onStopped()
        return stopWasRequested
    }

    fun onStopped() {
        phase = Phase.STOPPED
        stopPending = false
    }

    /** Returns false if a newer start is already in flight and must not be disturbed. */
    fun onDestroyed(): Boolean {
        if (phase == Phase.STARTING) return false
        onStopped()
        return true
    }
}
