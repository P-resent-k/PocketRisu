import { beforeEach, describe, expect, test, vi } from 'vitest'

const kv = new Map<string, Uint8Array>()
const calls: string[] = []

vi.mock('../globalApi.svelte', () => ({
    toGetter: (v: any) => v,
    forageStorage: {
        async Init() {},
        async getItem(key: string) {
            calls.push(`get:${key}`)
            return kv.get(key) ?? null
        },
        async getItemsBatch(keys: string[], options?: { maxItemBytes?: number; fetchOmitted?: boolean }) {
            calls.push(`batch:${keys.length}:${options?.maxItemBytes ?? 'none'}:${options?.fetchOmitted ?? true}`)
            const out = new Map<string, Buffer | null>()
            for (const k of keys) {
                const raw = kv.get(k)
                if (!raw) {
                    out.set(k, null)
                    continue
                }
                if (options?.maxItemBytes && raw.length > options.maxItemBytes) {
                    continue
                }
                out.set(k, Buffer.from(raw))
            }
            return out
        },
        async setItem(key: string, value: Uint8Array) {
            calls.push(`set:${key}`)
            kv.set(key, value)
        },
        async removeItem(key: string) {
            calls.push(`remove:${key}`)
            kv.delete(key)
        },
        async keys(prefix: string) {
            calls.push(`keys:${prefix}`)
            return [...kv.keys()].filter((k) => k.startsWith(prefix))
        },
    },
}))

vi.mock('../parser/parser.svelte', () => ({ hasher: async () => '' }))
vi.mock('../storage/database.svelte', () => ({ getDatabase: () => ({ pluginStorageMeta: {} }) }))

describe('SafeLocalPluginStorage negative cache, warm-up, and owner dedupe', () => {
    beforeEach(() => {
        vi.resetModules()
        kv.clear()
        calls.length = 0
    })

    test('negative-caches null reads and skips removeItem + removeOwner for absent keys', async () => {
        const { SafeLocalPluginStorage } = await import('./pluginSafeClass')
        const storage = new SafeLocalPluginStorage('ld-plugin')

        expect(await storage.getItem('ld_plugin:active:room-empty')).toBeNull()
        expect(await storage.getItem('ld_plugin:active:room-empty')).toBeNull()
        expect(await storage.getItem('ld_plugin:active:room-empty')).toBeNull()
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(1)

        await storage.removeItem('ld_plugin:active:room-empty')
        expect(calls.filter((c) => c.startsWith('remove:'))).toHaveLength(0)

        // Writing populates value and owner once; repeat write from same plugin skips meta rewrite.
        await storage.setItem('ld_plugin:active:room-empty', { active: true })
        await storage.setItem('ld_plugin:active:room-empty', { active: false })
        const metaWrites = calls.filter((c) => c.startsWith('set:cache/plugin-storage-meta/'))
        expect(metaWrites).toHaveLength(1)

        // Removing existing key deletes data + meta once; second remove is a no-op.
        calls.length = 0
        await storage.removeItem('ld_plugin:active:room-empty')
        await storage.removeItem('ld_plugin:active:room-empty')
        expect(calls.filter((c) => c.startsWith('remove:cache/plugin-storage/'))).toHaveLength(1)
        expect(calls.filter((c) => c.startsWith('remove:cache/plugin-storage-meta/'))).toHaveLength(1)
    })

    test('warmLocalPluginStorage preloads small keys in one batch and serves absent keys with 0 reads/removes', async () => {
        const { makeEncodedStorageKey } = await import('../storage/persistentKv')
        const enc = new TextEncoder()
        kv.set(makeEncodedStorageKey('cache/plugin-storage/', 'ad_plugin:room-1'), enc.encode(JSON.stringify({ ok: 1 })))
        kv.set(makeEncodedStorageKey('cache/plugin-storage/', 'ad_plugin:room-2'), enc.encode(JSON.stringify({ ok: 2 })))
        kv.set(makeEncodedStorageKey('cache/plugin-storage/', 'tts:huge'), enc.encode(JSON.stringify('x'.repeat(300 * 1024))))

        const { SafeLocalPluginStorage, warmLocalPluginStorage } = await import('./pluginSafeClass')
        await warmLocalPluginStorage()

        const storage = new SafeLocalPluginStorage('ad-plugin')
        expect(await storage.getItem('ad_plugin:room-1')).toEqual({ ok: 1 })
        expect(await storage.getItem('ad_plugin:room-2')).toEqual({ ok: 2 })
        expect(await storage.getItem('ad_plugin:room-never-visited')).toBeNull()
        await storage.removeItem('ld_plugin:active:room-never-visited')

        expect(calls.filter((c) => c.startsWith('batch:'))).toEqual(['batch:3:262144:false'])
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(0)
        expect(calls.filter((c) => c.startsWith('remove:'))).toHaveLength(0)

        // Oversized blob was intentionally skipped during warm-up and still loads lazily on demand.
        const huge = await storage.getItem<string>('tts:huge')
        expect(huge?.length).toBe(300 * 1024)
        expect(calls.filter((c) => c.startsWith('get:'))).toHaveLength(1)
    })
})
