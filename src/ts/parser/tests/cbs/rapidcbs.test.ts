import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { writable } from 'svelte/store'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { risuChatParser } from '../../parser.svelte'
import { prepareRapidCbs, tryRapidCbs } from '../../rapidcbs/adapter'
import { DBState } from '../../../stores.svelte'
import { getModuleLorebooks } from '../../../process/modules'

vi.mock('../../../storage/database.svelte', () => ({
    appVer: '1.19.0',
    getDatabase: () => DBState.db,
    getCurrentCharacter: () => DBState.db.characters[0],
    getCurrentChat: () => DBState.db.characters[0].chats[0],
}))
vi.mock('../../../globalApi.svelte', () => ({
    aiWatermarkingLawApplies: () => false,
    getFileSrc: async () => '',
}))
vi.mock('../../../stores.svelte', () => ({
    DBState: { db: {} },
    selIdState: { selId: 0 },
    selectedCharID: writable(0),
    CurrentTriggerIdStore: writable('button'),
}))
vi.mock('../../../process/modules', () => ({
    getModules: () => [{ namespace: 'lightboard', assetManifest: { id: 'lb' } }],
    getModuleLorebooks: vi.fn(() => [{ content: 'module' }]),
}))
vi.mock('../../../storage/assetManifestCache', () => ({
    getCachedFullAssetManifest: (id: string) => id === 'lb' ? [['portrait', 'key', 'png']] : undefined,
}))

const chat = {
    message: [{ role: 'user', data: 'hello' }, { role: 'char', data: 'hi' }],
    localLore: [{ content: 'local' }],
    scriptstate: {} as Record<string, string>,
}
const db = DBState.db
const pad = 'a'.repeat(300)

beforeAll(async () => {
    // Load the actual pinned WASM, without fetching anything from a server.
    const path = createRequire(import.meta.url).resolve('@panpka/rapidcbs/rcbs.wasm')
    const fetchWasm = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(readFileSync(path)))
    try {
        await Promise.all([prepareRapidCbs(), prepareRapidCbs()])
        expect(fetchWasm).toHaveBeenCalledTimes(1)
    } finally {
        fetchWasm.mockRestore()
    }
})

beforeEach(() => {
    chat.scriptstate = {}
    Object.assign(db, {
        rapidCbs: false, username: 'User', aiModel: 'test', templateDefaultVariables: 'hp=50',
        globalChatVariables: { test: 'global' },
        characters: [{
            name: 'Alice', nickname: 'Al', chatPage: 0, chats: [chat], defaultVariables: 'hp=10',
            desc: 'Hey {{char}}', globalLore: [{ content: 'character' }],
            additionalAssets: [['face', 'id', 'png']], prebuiltAssetCommand: true,
        }],
    })
})

test.each([
    '{{#each [1,2,3] as n}}{{slot::n}}{{/}}',
    '{{#when::1}}{{settempvar::v::1}}{{:else}}{{settempvar::v::2}}{{/when}}{{tempvar::v}}',
    '{{module_enabled::lightboard}} {{module_assetlist::lightboard}} {{assetlist}} {{chardisplayasset}}',
    '{{history}} {{lorebook}}',
    pad + '<user> {{char}} {{description}} {{chatindex}} {{role}} {{trigger_id}}',
    pad + '{{getvar::hp}} {{getglobalvar::test}} {{getvar::absent}}',
    pad + '{{comment::abc}}{{setvar::hp::0}}',
])('WASM matches display parser: case %#', text => {
    const opt = { chara: 'Alice', chatID: 1, cbsConditions: { chatRole: 'char' }, rmVar: true, visualize: true }
    const expected = risuChatParser(text, { ...opt })
    expect(tryRapidCbs(text, opt, db)).toBe(expected)
    expect(chat.scriptstate).toEqual({})
})

test('buffers writes, observes defaults and commits once, including empty output', () => {
    const text = '{{#if 1}}{{addvar::hp::2}}{{getvar::hp}}{{/}}'
    expect(tryRapidCbs(text, { runVar: true }, db)).toBe('12')
    expect(chat.scriptstate).toEqual({ $hp: '12' })
    db.rapidCbs = true
    expect(risuChatParser('{{#if 1}}{{addvar::hp::2}}{{/}}', { runVar: true })).toBe('')
    expect(chat.scriptstate).toEqual({ $hp: '14' })
})

test('a failed render discards pending writes before the original parser runs', () => {
    const text = pad + '{{addvar::hp::1}}{{element::[1]::0}}'
    expect(tryRapidCbs(text, { runVar: true }, db)).toBeUndefined()
    expect(chat.scriptstate).toEqual({})
    // Non-string element results also throw in the original parser. Use a
    // transient host error to exercise successful fallback independently.
    vi.mocked(getModuleLorebooks).mockImplementationOnce(() => { throw new Error('unavailable') })
    db.rapidCbs = true
    const output = risuChatParser('{{addvar::hp::1}}{{lorebook}}', { runVar: true })
    expect(output).toContain('module')
    expect(chat.scriptstate).toEqual({ $hp: '11' })
    expect(tryRapidCbs('{{#if 1}}ready{{/}}', {}, db)).toBe('ready')
})

test('only accelerates eligible calls, and never drops aliases or legacy syntax', () => {
    expect(tryRapidCbs('plain', {}, db)).toBe('plain')
    for (const text of ['<BOT>', '{#x#}', '{{char}}']) expect(tryRapidCbs(text, {}, db)).toBeUndefined()
    for (const opt of [{ var: {} }, { callStack: 1 }, { consistantChar: true }, { db: { ...db } }]) {
        expect(tryRapidCbs('{{#if 1}}ok{{/}}', opt, db)).toBeUndefined()
    }
})
