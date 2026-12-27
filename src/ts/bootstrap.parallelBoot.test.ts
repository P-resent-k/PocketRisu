import { beforeEach, describe, expect, test, vi } from 'vitest'
import { get, writable } from 'svelte/store'

function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
    })
    return { promise, resolve, reject }
}

const mocks = vi.hoisted(() => ({
    init: vi.fn<() => Promise<void>>(),
    getRisuAccountImportStatus: vi.fn<() => Promise<{ blocking: boolean }>>(),
    getItem: vi.fn<(key: string) => Promise<Uint8Array | null>>(),
    setDatabase: vi.fn(),
    setPatchSyncBaseline: vi.fn(),
    decodeRisuSave: vi.fn(),
    loadRapidCBS: vi.fn(() => Promise.resolve()),
    accountImportBlocking: null as any,
    loadedStore: null as any,
}))

vi.mock('./globalApi.svelte', () => ({
    forageStorage: {
        Init: () => mocks.init(),
        getRisuAccountImportStatus: () => mocks.getRisuAccountImportStatus(),
        getItem: (key: string) => mocks.getItem(key),
        setItem: vi.fn(async () => null),
        keys: vi.fn(async () => []),
        createAuth: vi.fn(async () => 'tok'),
        getSessionId: vi.fn(async () => 'sid'),
    },
    saveDb: vi.fn(),
    setPatchSyncBaseline: (...args: any[]) => mocks.setPatchSyncBaseline(...args),
    getDbBackups: vi.fn(async () => []),
    checkCharOrder: vi.fn(),
}))

vi.mock('./stores.svelte', () => {
    const accountImportBlocking = writable(false)
    const loadedStore = writable(false)
    mocks.accountImportBlocking = accountImportBlocking
    mocks.loadedStore = loadedStore
    return {
        MobileGUI: writable(false),
        botMakerMode: writable(false),
        selectedCharID: writable(-1),
        loadedStore,
        DBState: { db: {} },
        LoadingStatusState: { text: '' },
        bootBackupPromptStore: writable(null),
        accountImportBlocking,
    }
})

vi.mock('./storage/database.svelte', () => ({
    setDatabase: (...args: any[]) => mocks.setDatabase(...args),
    defaultSdDataFunc: vi.fn(),
    getDatabase: vi.fn(() => ({ didFirstSetup: false, characters: [], modules: [] })),
    changeToThemePreset: vi.fn(),
    isChatStub: vi.fn(() => false),
    purgeUnsupportedGroupChats: vi.fn(),
}))

vi.mock('./storage/risuSave', () => ({
    decodeRisuSave: (...args: any[]) => mocks.decodeRisuSave(...args),
    encodeRisuSaveLegacy: vi.fn(() => new Uint8Array([1, 2, 3])),
}))

vi.mock('./parser/rapidcbs', () => ({
    loadRapidCBS: () => mocks.loadRapidCBS(),
}))

vi.mock('src/lang', () => ({
    applyEarlyLanguage: vi.fn(),
    changeLanguage: vi.fn(),
    language: {},
}))

vi.mock('./characterArchive', () => ({ migrateLegacyTrash: vi.fn() }))
vi.mock('./storage/chatDraft', () => ({ chatDraftKey: vi.fn(), sweepOrphanDrafts: vi.fn() }))
vi.mock('./update', () => ({ checkRisuUpdate: vi.fn() }))
vi.mock('./publicStats', () => ({ fetchPublicStats: vi.fn() }))
vi.mock('./transferSize', () => ({ recordDbTransferSize: vi.fn() }))
vi.mock('./plugins/plugins.svelte', () => ({ loadPlugins: vi.fn() }))
vi.mock('./plugins/pluginStorageStore', () => ({ warmSmallKeys: vi.fn() }))
vi.mock('./plugins/pluginSafeClass', () => ({ warmLocalPluginStorage: vi.fn() }))
vi.mock('./alert', () => ({
    alertError: vi.fn(),
    alertMd: vi.fn(),
    waitAlert: vi.fn(),
    alertConfirm: vi.fn(),
    alertInput: vi.fn(),
}))
vi.mock('./characterCards', () => ({ characterURLImport: vi.fn() }))
vi.mock('./storage/defaultPrompts', () => ({
    defaultJailbreak: '',
    defaultMainPrompt: '',
    oldJailbreak: '',
    oldMainPrompt: '',
}))
vi.mock('./gui/animation', () => ({ updateAnimationSpeed: vi.fn() }))
vi.mock('./gui/colorscheme', () => ({ updateColorScheme: vi.fn(), updateTextThemeAndCSS: vi.fn() }))
vi.mock('./observer.svelte', () => ({ startObserveDom: vi.fn() }))
vi.mock('./gui/guisize', () => ({ updateGuisize: vi.fn() }))
vi.mock('./characters', () => ({ changeChar: vi.fn(), updateLorebooks: vi.fn() }))
vi.mock('./hotkey', () => ({ initMobileGesture: vi.fn() }))
vi.mock('./process/modules', () => ({ moduleUpdate: vi.fn() }))
vi.mock('./model/modellist', () => ({ registerModelDynamic: vi.fn() }))
vi.mock('./process/request/jobRecovery', () => ({ initModelJobRecovery: vi.fn() }))
vi.mock('./storage/chatStorage', () => ({ convertStubsToPlaceholders: vi.fn() }))

import { loadData } from './bootstrap'

describe('bootstrap loadData parallelizes account import status and database.bin read', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.accountImportBlocking.set(false)
        mocks.loadedStore.set(false)
    })

    test('starts getRisuAccountImportStatus and database.bin read concurrently after Init(), and aborts cleanly when blocking=true', async () => {
        const order: string[] = []
        const initGate = deferred<void>()
        const statusGate = deferred<{ blocking: boolean }>()
        const dbGate = deferred<Uint8Array | null>()

        mocks.init.mockImplementation(() => {
            order.push('init:start')
            return initGate.promise.then(() => { order.push('init:done') })
        })
        mocks.getRisuAccountImportStatus.mockImplementation(() => {
            order.push('status:start')
            return statusGate.promise
        })
        mocks.getItem.mockImplementation((key) => {
            order.push(`getItem:${key}`)
            return dbGate.promise
        })

        const run = loadData()
        // Neither network call should start before Init() resolves.
        await Promise.resolve()
        expect(order).toEqual(['init:start'])

        initGate.resolve()
        await Promise.resolve()
        await Promise.resolve()

        // Both requests must be in flight concurrently BEFORE statusGate resolves!
        expect(order).toEqual([
            'init:start',
            'init:done',
            'status:start',
            'getItem:database/database.bin',
        ])

        // If blocking=true, loadData sets accountImportBlocking and exits early
        // without decoding/setting database; a subsequent DB failure must NOT leak
        // as an unhandled rejection.
        statusGate.resolve({ blocking: true })
        await run
        expect(get(mocks.accountImportBlocking)).toBe(true)
        expect(mocks.decodeRisuSave).not.toHaveBeenCalled()
        expect(mocks.setDatabase).not.toHaveBeenCalled()

        // Rejecting the discarded DB promise later should be safely swallowed.
        dbGate.reject(new Error('aborted during blocking import'))
        await Promise.resolve()
        await Promise.resolve()
    })

    test('continues booting with parallel database.bin read when getRisuAccountImportStatus rejects', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const statusGate = deferred<{ blocking: boolean }>()
        const dbGate = deferred<Uint8Array | null>()
        const stopSentinel = new Error('stop-after-decode')

        mocks.init.mockResolvedValue()
        mocks.getRisuAccountImportStatus.mockReturnValue(statusGate.promise)
        mocks.getItem.mockReturnValue(dbGate.promise)
        mocks.decodeRisuSave.mockImplementationOnce(() => {
            throw stopSentinel
        })

        const run = loadData()
        await Promise.resolve()
        await Promise.resolve()
        expect(mocks.getRisuAccountImportStatus).toHaveBeenCalledTimes(1)
        expect(mocks.getItem).toHaveBeenCalledWith('database/database.bin')

        statusGate.reject(new Error('offline status check'))
        dbGate.resolve(new Uint8Array([9, 8, 7]))
        await run

        expect(get(mocks.accountImportBlocking)).toBe(false)
        expect(mocks.decodeRisuSave).toHaveBeenCalledWith(new Uint8Array([9, 8, 7]))
        warnSpy.mockRestore()
    })
})
