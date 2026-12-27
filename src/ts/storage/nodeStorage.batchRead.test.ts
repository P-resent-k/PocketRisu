import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('../alert', () => ({
    alertInput: vi.fn(),
    waitAlert: vi.fn(),
    notifyError: vi.fn(),
}))

vi.mock('./risuSave', () => ({
    decodeRisuSave: vi.fn(),
    encodeRisuSaveLegacy: vi.fn(),
}))

vi.mock('./database.svelte', () => ({
    normalizeChat: (chat: any) => chat,
}))

const { NodeStorage } = await import('./nodeStorage')

const hex = (s: string) => Buffer.from(s, 'utf-8').toString('hex')

function setUpStorage(fetchMock: ReturnType<typeof vi.fn>) {
    ;(NodeStorage as any).sessionInitialized = true
    ;(NodeStorage as any).sessionPending = null

    const storage = new NodeStorage(fetchMock as any, {
        baseDelayMs: 0,
        delay: vi.fn(async () => {}),
        random: () => 1,
    })
    storage.authChecked = true
    vi.spyOn(storage, 'createAuth').mockResolvedValue('token')
    return storage
}

describe('NodeStorage batch read & coalescing', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
    })

    test('getItemsBatch decodes base64 payloads, maps nulls, and falls back for omitted keys', async () => {
        const k1 = 'plugin-storage/a'
        const k2 = 'cache/b'
        const k3 = 'plugin-storage/omitted'

        const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
            if (url === '/api/read/batch') {
                const body = JSON.parse(String(init?.body ?? '{}'))
                expect(body.paths).toEqual([hex(k1), hex(k2), hex(k3)])
                return new Response(JSON.stringify({
                    items: {
                        [hex(k1)]: Buffer.from('one').toString('base64'),
                        [hex(k2)]: null,
                    },
                    truncated: true,
                }), { status: 200, headers: { 'content-type': 'application/json' } })
            }
            if (url === '/api/read') {
                const fp = new Headers(init?.headers).get('file-path')
                expect(fp).toBe(hex(k3))
                return new Response(Buffer.from('three'), { status: 200 })
            }
            throw new Error(`Unexpected URL: ${url}`)
        })

        const storage = setUpStorage(fetchMock)
        const res = await storage.getItemsBatch([k1, k2, k3])

        expect(res.get(k1)?.toString('utf-8')).toBe('one')
        expect(res.get(k2)).toBeNull()
        expect(res.get(k3)?.toString('utf-8')).toBe('three')
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('getItemsBatch falls back cleanly on 404 and disables future batch requests', async () => {
        const k1 = 'plugin-storage/x'
        const k2 = 'plugin-storage/y'

        const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
            if (url === '/api/read/batch') {
                return new Response('Not Found', { status: 404 })
            }
            if (url === '/api/read') {
                const fp = new Headers(init?.headers).get('file-path')
                if (fp === hex(k1)) return new Response(Buffer.from('val-x'), { status: 200 })
                if (fp === hex(k2)) return new Response(Buffer.from('val-y'), { status: 200 })
            }
            throw new Error(`Unexpected URL: ${url}`)
        })

        const storage = setUpStorage(fetchMock)
        const first = await storage.getItemsBatch([k1, k2])
        expect(first.get(k1)?.toString('utf-8')).toBe('val-x')
        expect(first.get(k2)?.toString('utf-8')).toBe('val-y')

        // Second call should skip /api/read/batch completely.
        const second = await storage.getItemsBatch([k1])
        expect(second.get(k1)?.toString('utf-8')).toBe('val-x')
        const batchCalls = fetchMock.mock.calls.filter(([url]) => url === '/api/read/batch')
        expect(batchCalls).toHaveLength(1)
    })

    test('concurrent getItem calls on plugin-storage/ and cache/ coalesce into one /api/read/batch', async () => {
        const k1 = 'plugin-storage/k1'
        const k2 = 'cache/k2'

        const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
            if (url === '/api/read/batch') {
                const body = JSON.parse(String(init?.body ?? '{}'))
                expect(body.paths).toEqual([hex(k1), hex(k2)])
                return new Response(JSON.stringify({
                    items: {
                        [hex(k1)]: Buffer.from('v1').toString('base64'),
                        [hex(k2)]: Buffer.from('v2').toString('base64'),
                    },
                    truncated: false,
                }), { status: 200, headers: { 'content-type': 'application/json' } })
            }
            if (url === '/api/read') {
                return new Response(Buffer.from('db-bytes'), { status: 200 })
            }
            throw new Error(`Unexpected URL: ${url}`)
        })

        const storage = setUpStorage(fetchMock)
        const [v1, v2, db] = await Promise.all([
            storage.getItem(k1),
            storage.getItem(k2),
            storage.getItem('database/database.bin'),
        ])

        expect(v1.toString('utf-8')).toBe('v1')
        expect(v2.toString('utf-8')).toBe('v2')
        expect(db.toString('utf-8')).toBe('db-bytes')
        expect(fetchMock.mock.calls.filter(([u]) => u === '/api/read/batch')).toHaveLength(1)
        expect(fetchMock.mock.calls.filter(([u]) => u === '/api/read')).toHaveLength(1)
    })
})
