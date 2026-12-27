package app.pocketrisu.fold

import app.pocketrisu.fold.webview.ChunkedDownloadAssembler
import app.pocketrisu.fold.webview.ChunkedDownloadAssembler.Result
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.Base64

class ChunkedDownloadAssemblerTest {

    @get:Rule
    val folder = TemporaryFolder()

    private class Saved(val name: String, val mime: String, val bytes: ByteArray)

    private val saved = mutableListOf<Saved>()
    private var now = 0L
    private lateinit var staging: File
    private lateinit var assembler: ChunkedDownloadAssembler

    @Before
    fun setUp() {
        staging = folder.newFolder("staging")
        assembler = newAssembler()
    }

    private fun newAssembler(
        commit: (File, String, String) -> Unit = { file, name, mime -> saved += Saved(name, mime, file.readBytes()) }
    ) = ChunkedDownloadAssembler(
        stagingDir = staging,
        maxFileBytes = 1_000L,
        maxTotalBytes = 1_500L,
        maxConcurrent = 2,
        idleTimeoutMs = 100L,
        nowMs = { now },
        commit = commit
    )

    private fun b64(text: String) = Base64.getEncoder().encodeToString(text.toByteArray())

    private fun assertNothingLeft() {
        assertEquals(0, assembler.activeCount)
        assertEquals(emptyList<String>(), staging.list().orEmpty().toList())
    }

    @Test
    fun inOrderChunks_areReassembledAndCommitted() {
        assertEquals(Result.Accepted, assembler.begin("a", "dir/캐릭터 1.json", "application/json", 6L))
        assertEquals(Result.Accepted, assembler.chunk("a", 0, b64("abc")))
        assertEquals(Result.Accepted, assembler.chunk("a", 1, b64("def")))
        assertEquals(Result.Completed("캐릭터_1.json"), assembler.end("a", 2))

        assertEquals("application/json", saved.single().mime)
        assertArrayEquals("abcdef".toByteArray(), saved.single().bytes)
        assertNothingLeft()
    }

    @Test
    fun emptyFile_isCommitted() {
        assembler.begin("a", "empty.txt", "text/plain", 0L)
        assertEquals(Result.Completed("empty.txt"), assembler.end("a", 0))
        assertEquals(0, saved.single().bytes.size)
    }

    @Test
    fun reorderedOrDuplicatedChunk_failsWithoutSaving() {
        for (badSeq in listOf(1, -1)) {
            assembler.begin("a", "x", "", 6L)
            assertTrue(assembler.chunk("a", badSeq, b64("def")) is Result.Failed)
            assertEquals(Result.Unknown, assembler.chunk("a", 0, b64("abc")))
            assertEquals(Result.Unknown, assembler.end("a", 2))
        }
        assembler.begin("a", "x", "", 6L)
        assembler.chunk("a", 0, b64("abc"))
        assertTrue(assembler.chunk("a", 0, b64("abc")) is Result.Failed)
        assertTrue(saved.isEmpty())
        assertNothingLeft()
    }

    @Test
    fun missingChunk_failsAtEnd() {
        assembler.begin("a", "x", "", 6L)
        assembler.chunk("a", 0, b64("abc"))
        assertTrue(assembler.end("a", 2) is Result.Failed)

        // The end marker alone, as when it overtook the only chunk of a small file
        assembler.begin("b", "x", "", 3L)
        assertTrue(assembler.end("b", 1) is Result.Failed)
        assertTrue(saved.isEmpty())
        assertNothingLeft()
    }

    @Test
    fun sizeMismatch_failsInBothDirections() {
        assembler.begin("short", "x", "", 10L)
        assembler.chunk("short", 0, b64("abc"))
        assertTrue(assembler.end("short", 1) is Result.Failed)

        assembler.begin("long", "x", "", 2L)
        assertTrue(assembler.chunk("long", 0, b64("abc")) is Result.Failed)
        assertTrue(assembler.begin("unknown", "x", "", -1L) is Result.Failed)
        assertTrue(saved.isEmpty())
        assertNothingLeft()
    }

    @Test
    fun invalidBase64_andUnknownTransfer_areRejected() {
        assembler.begin("a", "x", "", 3L)
        assertTrue(assembler.chunk("a", 0, "%%%") is Result.Failed)
        assertEquals(Result.Unknown, assembler.chunk("never-begun", 0, b64("abc")))
        assertNothingLeft()
    }

    @Test
    fun commitFailure_isReportedAndCleanedUp() {
        assembler = newAssembler { _, _, _ -> throw IOException("disk full") }
        assembler.begin("a", "x", "", 3L)
        assembler.chunk("a", 0, b64("abc"))
        assertTrue(assembler.end("a", 1) is Result.Failed)
        assertNothingLeft()
    }

    @Test
    fun limits_applyToFileSizeTotalSizeAndConcurrency() {
        assertTrue(assembler.begin("huge", "x", "", 1_001L) is Result.Failed)

        assertEquals(Result.Accepted, assembler.begin("a", "x", "", 1_000L))
        assertTrue(assembler.begin("overTotal", "x", "", 501L) is Result.Failed)
        assertEquals(Result.Accepted, assembler.begin("b", "x", "", 500L))
        assertTrue(assembler.begin("third", "x", "", 0L) is Result.Failed)

        // Transfers whose frame vanished stop blocking new ones
        now += 101L
        assertEquals(Result.Accepted, assembler.begin("c", "x", "", 1_000L))
        assertEquals(1, assembler.activeCount)
        assembler.abortAll()
        assertNothingLeft()
    }

    /** Same confinement as RisuMessageDispatcher: fire-and-forget launches on limitedParallelism(1). */
    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun serialDispatcher_keepsLaunchOrder() = runBlocking {
        val scope = CoroutineScope(Job() + Dispatchers.IO.limitedParallelism(1))
        val expected = StringBuilder()
        repeat(200) { round ->
            val jobs = mutableListOf<Job>()
            val parts = (0 until 5).map { "$round-$it;" }
            val size = parts.sumOf { it.length }.toLong()
            expected.append(parts.joinToString(""))
            jobs += scope.launch { assembler.begin("t$round", "x", "", size) }
            parts.forEachIndexed { i, part -> jobs += scope.launch { assembler.chunk("t$round", i, b64(part)) } }
            jobs += scope.launch { assembler.end("t$round", parts.size) }
            jobs.joinAll()
        }
        assertEquals(200, saved.size)
        assertEquals(expected.toString(), saved.joinToString("") { String(it.bytes) })
    }
}
