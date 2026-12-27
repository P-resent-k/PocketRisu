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
    test('warms lightweight config keys (<=16 KiB) in one batch and skips larger shards', async () => {
        seed('small-1', { n: 1 })
        seed('small-2', { n: 2 })
        seed('shard', 'x'.repeat(32 * 1024))

        await store.init()
        const [a, b] = await Promise.all([
            store.getItem('small-1'),
            store.getItem('small-2'),
        ])
        expect(a).toEqual({ n: 1 })
        expect(b).toEqual({ n: 2 })
        expect(calls.filter((c) => c.startsWith('batch:'))).toEqual(['batch:2'])
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(0)

        // Larger room shard is fetched lazily on demand.
        const shard = await store.getItem('shard')
        expect(typeof shard).toBe('string')
        expect(shard.length).toBe(32 * 1024)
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

    test('skips absent reads while index is fresh, then negative-caches stale misses and skips redundant removes', async () => {
        const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(2_000_000)
        try {
            await store.init()
            calls.length = 0

            // While fresh (<10s), absent key returns null with 0 server reads & 0 removes.
            expect(await store.getItem('absent-boot')).toBeNull()
            await store.removeItem('absent-boot')
            expect(calls.filter((c) => c.startsWith('get:') || c.startsWith('remove:'))).toHaveLength(0)

            // Once index ages past 10s trust window, first probe checks server and repeats hit negative cache.
            nowSpy.mockReturnValue(2_015_000)
            expect(await store.getItem('absent-room')).toBeNull()
            expect(await store.getItem('absent-room')).toBeNull()
            expect(await store.getItem('absent-room')).toBeNull()
            expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(1)

            // Removing an already-confirmed-absent key skips /api/remove completely.
            await store.removeItem('absent-room')
            expect(calls.filter((c) => c.startsWith('remove:'))).toHaveLength(0)

        // Writing the key clears negative cache.
        await store.setItem('absent-room', { ok: true })
        expect(await store.getItem('absent-room')).toEqual({ ok: true })
        } finally {
            nowSpy.mockRestore()
        }
    })

    test('deferWarm skips batch during init and warms smallest keys first when triggered later', async () => {
        // Seed 405 small keys: 5 larger (~8 KiB) inserted first, followed by 400 tiny keys.
        for (let i = 0; i < 5; i++) {
            seed(`medium-${i}`, 'm'.repeat(8 * 1024))
        }
        for (let i = 0; i < 400; i++) {
            seed(`tiny-${i}`, { i })
        }

        await store.init({ deferWarm: true })
        expect(calls.filter((c) => c.startsWith('batch:'))).toHaveLength(0)

        await store.warmSmallKeys()
        expect(calls.filter((c) => c.startsWith('batch:'))).toEqual(['batch:400'])

        // All 400 tiny keys should now hit memory with 0 extra getItem calls.
        calls.length = 0
        expect(await store.getItem('tiny-0')).toEqual({ i: 0 })
        expect(await store.getItem('tiny-399')).toEqual({ i: 399 })
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(0)

        // The 5 larger keys excluded by the 400-key cap remain lazy on-demand.
        const med = await store.getItem('medium-0')
        expect(med.length).toBe(8 * 1024)
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(1)
    })
})
