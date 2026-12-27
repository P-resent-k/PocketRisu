package app.pocketrisu.fold.service

import app.pocketrisu.fold.service.ServiceStartGate.PublishAction
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ServiceStartGateTest {
    private val gate = ServiceStartGate()

    @Test
    fun publishesWhileStarting_doNotStartTwice() {
        assertEquals(PublishAction.START, gate.onPublish())
        assertEquals(PublishAction.WAIT_FOR_START, gate.onPublish())
        assertTrue(gate.onForegroundStarted())
        assertEquals(PublishAction.NOTIFY, gate.onPublish())
    }

    @Test
    fun stopBeforeStartForeground_isDeferred() {
        gate.onPublish()
        assertFalse(gate.onStopRequested())
        assertFalse(gate.onForegroundStarted())
        assertEquals(PublishAction.START, gate.onPublish())
    }

    @Test
    fun publishAfterDeferredStop_cancelsTheStop() {
        gate.onPublish()
        gate.onStopRequested()
        assertEquals(PublishAction.WAIT_FOR_START, gate.onPublish())
        assertTrue(gate.onForegroundStarted())
    }

    @Test
    fun failedStart_isRetriedByNextPublish() {
        gate.onPublish()
        assertFalse(gate.onStartFailed())
        assertEquals(PublishAction.START, gate.onPublish())
    }

    @Test
    fun lateDestroyOfOldInstance_doesNotDisturbNewStart() {
        gate.onPublish()
        gate.onForegroundStarted()
        assertTrue(gate.onStopRequested())
        assertEquals(PublishAction.START, gate.onPublish())
        assertFalse(gate.onDestroyed())
        assertTrue(gate.onForegroundStarted())
        assertTrue(gate.onDestroyed())
        assertEquals(PublishAction.START, gate.onPublish())
    }
}
