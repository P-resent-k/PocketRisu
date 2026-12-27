import { beforeEach, describe, expect, test, vi } from 'vitest'

const kv = new Map<string, Uint8Array>()
const calls: string[] = []
let holdBatchResolve: (() => void) | null = null

vi.mock('../globalApi.svelte', () => ({
    forageStorage: {
        async Init() {},
        async getPluginStorageIndex() {
            calls.push('index')
            const entries = [...kv.entries()]
                .filter(([k]) => k.startsWith('plugin-storage/'))
                .map(([k, v]) => ({
                    key: Buffer.from(k.slice('plugin-storage/'.length), 'base64url').toString('utf-8'),
                    size: v.length,
                }))
            return { entries, migrated: true }
        },
        async getItemsBatch(keys: string[]) {
            calls.push(`batch:${keys.length}`)
            if (holdBatchResolve) {
                await new Promise<void>((resolve) => {
                    const prev = holdBatchResolve
                    holdBatchResolve = () => {
                        prev?.()
                        resolve()
                    }
                })
            }
            const out = new Map<string, Buffer | null>()
            for (const k of keys) {
                const raw = kv.get(k)
                out.set(k, raw ? Buffer.from(raw) : null)
            }
            return out
        },
        async getItem(key: string) {
            calls.push('get:' + key)
            return kv.get(key) ?? null
        },
        async getPluginStorageAll() {},
        async setItem(key: string, value: Uint8Array) {
            calls.push('set:' + key)
            kv.set(key, value)
        },
        async removeItem(key: string) {
            calls.push('remove:' + key)
            kv.delete(key)
        },
    },
}))

vi.mock('../alert', () => ({ alertError: vi.fn() }))
vi.mock('../parser/parser.svelte', () => ({ hasher: async () => '' }))

const store = await import('./pluginStorageStore')
const enc = new TextEncoder()

function seed(key: string, value: unknown) {
    kv.set(store.kvKeyFor(key), enc.encode(JSON.stringify(value)))
}

beforeEach(() => {
    vi.clearAllMocks()
    kv.clear()
    calls.length = 0
    holdBatchResolve = null
    store._resetForTests()
})

describe('pluginStorageStore small-key warm-up', () => {
    test('warms small keys in one batch and skips oversized blobs (>256 KiB)', async () => {
        seed('small-1', { n: 1 })
        seed('small-2', { n: 2 })
        seed('huge', 'x'.repeat(300 * 1024))

        await store.init()
        const [a, b] = await Promise.all([
            store.getItem('small-1'),
            store.getItem('small-2'),
        ])
        expect(a).toEqual({ n: 1 })
        expect(b).toEqual({ n: 2 })
        expect(calls.filter((c) => c.startsWith('batch:'))).toEqual(['batch:2'])
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(0)

        // Huge key is fetched lazily on demand.
        const huge = await store.getItem('huge')
        expect(typeof huge).toBe('string')
        expect(huge.length).toBe(300 * 1024)
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(1)
    })

    test('warm-up never overwrites a concurrent setItem or removeItem', async () => {
        seed('k1', 'old-1')
        seed('k2', 'old-2')

        let releaseBatch!: () => void
        holdBatchResolve = () => {}
        const origBatchGate = new Promise<void>((r) => { releaseBatch = r })
        const previousHold = holdBatchResolve
        holdBatchResolve = null
        // Seed manual pause via a promise that resolves when releaseBatch is called.
        const { forageStorage } = await import('../globalApi.svelte')
        const realBatch = (forageStorage as any).getItemsBatch
        vi.spyOn(forageStorage as any, 'getItemsBatch').mockImplementationOnce(async (keys: string[]) => {
            calls.push(`batch:${keys.length}`)
            await origBatchGate
            const out = new Map<string, Buffer | null>()
            // Return the stale pre-mutation snapshot.
            out.set(store.kvKeyFor('k1'), Buffer.from(JSON.stringify('old-1')))
            out.set(store.kvKeyFor('k2'), Buffer.from(JSON.stringify('old-2')))
            return out
        })
        void previousHold
        void realBatch

        await store.init()
        await store.setItem('k1', 'new-1')
        await store.removeItem('k2')

        releaseBatch()
        await new Promise((r) => setTimeout(r, 10))

        expect(await store.getItem('k1')).toBe('new-1')
        expect(await store.getItem('k2')).toBeNull()
    })

    test('negative-caches server misses and skips redundant removeItem on absent keys', async () => {
        await store.init()
        calls.length = 0

        // First probe hits server (preserving C4 cross-device semantics), repeats hit negative cache.
        expect(await store.getItem('absent-room')).toBeNull()
        expect(await store.getItem('absent-room')).toBeNull()
        expect(await store.getItem('absent-room')).toBeNull()
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(1)

        // Removing an already-confirmed-absent key skips /api/remove completely.
        await store.removeItem('absent-room')
        expect(calls.filter((c) => c.startsWith('remove:'))).toHaveLength(0)

        // Writing the key clears negative cache; refreshIndex also clears negative cache.
        await store.setItem('absent-room', { ok: true })
        expect(await store.getItem('absent-room')).toEqual({ ok: true })
    })
})
