import { afterAll, describe, expect, test } from 'vitest'
import { cp } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { Packr } from 'msgpackr'
import { spawnServer, type ServerHandle } from '../../test/compat/helpers/spawnServer.js'
import { createClient } from '../../test/compat/helpers/client.js'

const require = createRequire(import.meta.url)
const utils = require('./utils.cjs') as typeof import('./utils.cjs')
const MAGIC_RAW = Buffer.from([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 7])
const packr = new Packr({ useRecords: false })
const DB_KEY_HEX = Buffer.from('database/database.bin', 'utf-8').toString('hex')
const hex = (s: string) => Buffer.from(s, 'utf-8').toString('hex')

function encodeDb(extra: Record<string, unknown> = {}) {
    return Buffer.concat([MAGIC_RAW, packr.encode({
        characters: [],
        apiType: 'openai',
        botPresets: [],
        botPresetsId: 0,
        personas: [],
        moduleIntergration: [],
        selectedCharacter: 0,
        pluginCustomStorage: {},
        ...extra,
    })])
}

interface RawHttpResult {
    status: number
    headers: http.IncomingHttpHeaders
    body: Buffer
}

function rawRequest(
    port: number,
    method: string,
    reqPath: string,
    headers: Record<string, string> = {},
    body?: Buffer | string,
): Promise<RawHttpResult> {
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path: reqPath,
            method,
            headers,
        }, (res) => {
            const chunks: Buffer[] = []
            res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)))
            res.on('end', () => resolve({
                status: res.statusCode ?? 0,
                headers: res.headers,
                body: Buffer.concat(chunks),
            }))
        })
        req.on('error', reject)
        if (body !== undefined) req.write(body)
        req.end()
    })
}

const servers: ServerHandle[] = []
afterAll(async () => {
    await Promise.allSettled(servers.map((s) => s.cleanup()))
})

async function boot(opts: Parameters<typeof spawnServer>[0] = {}) {
    const srv = await spawnServer(opts)
    servers.push(srv)
    const client = await createClient(srv.port, srv.password)
    const loginRes = await fetch(`http://127.0.0.1:${srv.port}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: srv.password }),
    })
    const { token } = await loginRes.json() as { token: string }
    return { srv, client, token }
}

describe('Phase 1 server read cache and batch read', () => {
    test('GET /api/read for database.bin serves cached pre-gzipped bytes, honors 304, and invalidates on write/patch', async () => {
        const { srv, client, token } = await boot()

        const initialWrite = await client.fetch('/api/write', {
            method: 'POST',
            headers: {
                'file-path': DB_KEY_HEX,
                'content-type': 'application/octet-stream',
            },
            body: encodeDb({ username: 'Alice', note: 'v1' }),
        })
        expect(initialWrite.status).toBe(200)

        const br1 = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'gzip, deflate, br',
        })
        expect(br1.status).toBe(200)
        expect(br1.headers['cache-control']).toBe('private, no-store')
        expect(br1.headers['content-encoding']).toBe('br')
        expect(String(br1.headers['vary'] ?? '').toLowerCase()).toContain('accept-encoding')
        const etag1 = String(br1.headers['x-db-etag'] ?? '')
        expect(etag1.length).toBeGreaterThan(0)
        const decodedBr1 = utils.normalizeJSON(await utils.decodeRisuSave(zlib.brotliDecompressSync(br1.body))) as any
        expect(decodedBr1.username).toBe('Alice')

        const br2 = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'br',
        })
        expect(br2.status).toBe(200)
        expect(br2.headers['x-db-etag']).toBe(etag1)
        expect(br2.body.equals(br1.body)).toBe(true)

        const gz1 = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'gzip, deflate',
        })
        expect(gz1.status).toBe(200)
        expect(gz1.headers['cache-control']).toBe('private, no-store')
        expect(gz1.headers['content-encoding']).toBe('gzip')
        expect(String(gz1.headers['vary'] ?? '').toLowerCase()).toContain('accept-encoding')
        expect(gz1.headers['x-db-etag']).toBe(etag1)

        const decodedGz1 = utils.normalizeJSON(await utils.decodeRisuSave(zlib.gunzipSync(gz1.body))) as any
        expect(decodedGz1.username).toBe('Alice')

        const gz2 = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'gzip',
        })
        expect(gz2.status).toBe(200)
        expect(gz2.headers['x-db-etag']).toBe(etag1)
        expect(gz2.body.equals(gz1.body)).toBe(true)

        const rawRead = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'identity',
        })
        expect(rawRead.status).toBe(200)
        expect(rawRead.headers['cache-control']).toBe('private, no-store')
        expect(rawRead.headers['content-encoding']).toBeUndefined()
        expect(rawRead.headers['x-db-etag']).toBe(etag1)
        const decodedRaw = utils.normalizeJSON(await utils.decodeRisuSave(rawRead.body)) as any
        expect(decodedRaw.username).toBe('Alice')

        const notModified = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'if-none-match': etag1,
            'accept-encoding': 'gzip',
        })
        expect(notModified.status).toBe(304)
        expect(notModified.headers['cache-control']).toBe('private, no-store')

        // Mutate database via /api/patch and verify cache invalidates immediately.
        const expectedHash = utils.calculateHash(decodedRaw).toString(16)
        const patchRes = await client.fetch('/api/patch', {
            method: 'POST',
            headers: {
                'file-path': DB_KEY_HEX,
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                expectedHash,
                patch: [{ op: 'replace', path: '/username', value: 'Bob' }],
            }),
        })
        expect(patchRes.status).toBe(200)

        const gzAfterPatch = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'gzip',
        })
        expect(gzAfterPatch.status).toBe(200)
        expect(gzAfterPatch.headers['content-encoding']).toBe('gzip')
        const etag2 = String(gzAfterPatch.headers['x-db-etag'] ?? '')
        expect(etag2).not.toBe(etag1)
        const decodedAfterPatch = utils.normalizeJSON(await utils.decodeRisuSave(zlib.gunzipSync(gzAfterPatch.body))) as any
        expect(decodedAfterPatch.username).toBe('Bob')
    })

    test('POST /api/read/batch enforces auth and prefix scoping, returns base64 + null for missing', async () => {
        const { srv, client } = await boot()

        const unauth = await fetch(`http://127.0.0.1:${srv.port}/api/read/batch`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paths: [hex('plugin-storage/a')] }),
        })
        // PocketRisu checkAuth rejects missing/invalid auth with 400 (or 401/403).
        expect([400, 401, 403]).toContain(unauth.status)

        const k1 = 'plugin-storage/alpha'
        const k2 = 'cache/item-1'
        const kMissing = 'plugin-storage/missing'
        for (const [k, v] of [[k1, '{"v":1}'], [k2, 'hello-cache']] as const) {
            const w = await client.fetch('/api/write', {
                method: 'POST',
                headers: { 'file-path': hex(k), 'content-type': 'application/octet-stream' },
                body: Buffer.from(v, 'utf-8'),
            })
            expect(w.status).toBe(200)
        }

        // Disallowed prefixes and malformed payloads must be rejected with 400.
        for (const badBody of [
            { paths: [] },
            { paths: [123] },
            { paths: ['not-hex!'] },
            { paths: [DB_KEY_HEX] },
            { paths: [hex('assets/secret.png')] },
        ]) {
            const badRes = await client.fetch('/api/read/batch', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(badBody),
            })
            expect(badRes.status).toBe(400)
        }

        const okRes = await client.fetch('/api/read/batch', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paths: [hex(k1), hex(k2), hex(kMissing), hex(k1)] }),
        })
        expect(okRes.status).toBe(200)
        const payload = await okRes.json() as { items: Record<string, string | null>; truncated: boolean }
        expect(payload.truncated).toBe(false)
        expect(Buffer.from(payload.items[hex(k1)]!, 'base64').toString('utf-8')).toBe('{"v":1}')
        expect(Buffer.from(payload.items[hex(k2)]!, 'base64').toString('utf-8')).toBe('hello-cache')
        expect(payload.items[hex(kMissing)]).toBeNull()

        // maxItemBytes omits oversized blobs cleanly while returning small items.
        const kBig = 'cache/big-blob'
        const wBig = await client.fetch('/api/write', {
            method: 'POST',
            headers: { 'file-path': hex(kBig), 'content-type': 'application/octet-stream' },
            body: Buffer.alloc(4096, 65),
        })
        expect(wBig.status).toBe(200)
        const cappedRes = await client.fetch('/api/read/batch', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ paths: [hex(k1), hex(kBig)], maxItemBytes: 1024 }),
        })
        expect(cappedRes.status).toBe(200)
        const capped = await cappedRes.json() as { items: Record<string, string | null>; truncated: boolean }
        expect(capped.truncated).toBe(true)
        expect(Buffer.from(capped.items[hex(k1)]!, 'base64').toString('utf-8')).toBe('{"v":1}')
        expect(Object.prototype.hasOwnProperty.call(capped.items, hex(kBig))).toBe(false)
    })

    test('GET /api/read serves fast q1 Brotli fallback before debounce, upgrades to async pre-compressed q5, and drops stale generations', async () => {
        const { srv, client, token } = await boot({
            env: { RISU_DB_PRECOMPRESS_DEBOUNCE_MS: '80' },
        })

        // Build a highly compressible payload (~200 KB of varied repeated prose)
        // so q5 produces strictly smaller Brotli bytes than fast q1.
        const corpus = Array.from(
            { length: 1600 },
            (_, i) => `Section ${i % 37}: PocketRisu roleplay memory entry #${i} with narrative context alpha-beta-gamma-${i % 19}.`,
        ).join('\n')

        const writeRes = await client.fetch('/api/write', {
            method: 'POST',
            headers: {
                'file-path': DB_KEY_HEX,
                'content-type': 'application/octet-stream',
            },
            body: encodeDb({ username: 'PrecompressUser', note: corpus }),
        })
        expect(writeRes.status).toBe(200)

        // Immediate read before 80ms debounce -> hits fast async q1 fallback.
        const fastRes = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'br',
        })
        expect(fastRes.status).toBe(200)
        expect(fastRes.headers['cache-control']).toBe('private, no-store')
        expect(fastRes.headers['content-encoding']).toBe('br')
        const etag1 = String(fastRes.headers['x-db-etag'] ?? '')
        expect(etag1.length).toBeGreaterThan(0)
        const fastDecoded = utils.normalizeJSON(await utils.decodeRisuSave(zlib.brotliDecompressSync(fastRes.body))) as any
        expect(fastDecoded.username).toBe('PrecompressUser')
        expect(fastDecoded.note).toBe(corpus)

        // Wait for debounced background async q5 pre-compression to finish and replace snapshot.br.
        let upgraded: RawHttpResult | null = null
        const deadline = Date.now() + 3000
        while (Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 60))
            const nextRes = await rawRequest(srv.port, 'GET', '/api/read', {
                'risu-auth': token,
                'file-path': DB_KEY_HEX,
                'accept-encoding': 'br',
            })
            expect(nextRes.status).toBe(200)
            expect(nextRes.headers['cache-control']).toBe('private, no-store')
            expect(nextRes.headers['x-db-etag']).toBe(etag1)
            if (nextRes.body.length < fastRes.body.length) {
                upgraded = nextRes
                break
            }
        }
        expect(upgraded, 'expected background async q5 Brotli to replace fast q1 cache').not.toBeNull()
        const upgradedDecoded = utils.normalizeJSON(await utils.decodeRisuSave(zlib.brotliDecompressSync(upgraded!.body))) as any
        expect(upgradedDecoded.username).toBe('PrecompressUser')
        expect(upgradedDecoded.note).toBe(corpus)

        // Rapid patch invalidates generation so stale pre-compression cannot overwrite new DB.
        const expectedHash = utils.calculateHash(upgradedDecoded).toString(16)
        const patchRes = await client.fetch('/api/patch', {
            method: 'POST',
            headers: {
                'file-path': DB_KEY_HEX,
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                expectedHash,
                patch: [{ op: 'replace', path: '/username', value: 'UpdatedUser' }],
            }),
        })
        expect(patchRes.status).toBe(200)

        // Wait past debounce and confirm pre-compressed response reflects UpdatedUser (not stale PrecompressUser).
        await new Promise((r) => setTimeout(r, 200))
        const afterPatch = await rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': 'br',
        })
        expect(afterPatch.status).toBe(200)
        expect(afterPatch.headers['cache-control']).toBe('private, no-store')
        expect(afterPatch.headers['x-db-etag']).not.toBe(etag1)
        const afterDecoded = utils.normalizeJSON(await utils.decodeRisuSave(zlib.brotliDecompressSync(afterPatch.body))) as any
        expect(afterDecoded.username).toBe('UpdatedUser')
    })

    test('a restarted server pre-compresses database.bin to q5 without waiting for a read or an edit', async () => {
        const first = await boot()
        const note = Array.from(
            { length: 1600 },
            (_, i) => `Section ${i % 37}: memory entry #${i} with narrative context alpha-beta-${i % 19}.`,
        ).join('\n')
        const writeRes = await first.client.fetch('/api/write', {
            method: 'POST',
            headers: { 'file-path': DB_KEY_HEX, 'content-type': 'application/octet-stream' },
            body: encodeDb({ username: 'WarmUser', note }),
        })
        expect(writeRes.status).toBe(200)
        const exited = new Promise((r) => first.srv.child.once('exit', r))
        first.srv.child.kill('SIGTERM')
        await exited

        // The debounce never elapses, so only the startup warm-up can produce q5.
        const { srv, token } = await boot({
            env: { RISU_DB_PRECOMPRESS_DEBOUNCE_MS: '600000' },
            seedSave: (saveDir) => cp(path.join(first.srv.cwd, 'save'), saveDir, { recursive: true }),
        })
        const read = (encoding: string) => rawRequest(srv.port, 'GET', '/api/read', {
            'risu-auth': token,
            'file-path': DB_KEY_HEX,
            'accept-encoding': encoding,
        })
        const raw = await read('identity')
        const decoded = utils.normalizeJSON(await utils.decodeRisuSave(raw.body)) as any
        expect(decoded.username).toBe('WarmUser')
        const q5Length = zlib.brotliCompressSync(raw.body, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
        }).length

        await expect.poll(async () => (await read('br')).body.length, { timeout: 3000 }).toBe(q5Length)
        const br = await read('br')
        expect(zlib.brotliDecompressSync(br.body).equals(raw.body)).toBe(true)
    })
})
