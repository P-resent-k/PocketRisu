import { beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, tick, unmount } from 'svelte'
import { WeightedCache } from '../weightedCache'
import {
    clearChatBodyRenderCache,
    getChatBodyRenderCacheEpoch,
    peekChatBodyRenderCache,
    storeChatBodyRenderCache,
    _chatBodyRenderCacheSizeForTest,
} from './chatBodyRenderCache'
import ChatBody from 'src/lib/ChatScreens/ChatBody.svelte'
import { ParseMarkdown } from './parser.svelte'

vi.mock('src/ts/stores.svelte', () => ({
    DBState: {
        db: {
            autoTranslate: false,
            translator: '',
            hideAllImages: false,
            customQuotes: false,
            unformatQuotes: false,
            blockquoteStyling: false,
        },
    },
}))
vi.mock('src/ts/translator/translator', () => ({
    getLLMCache: vi.fn(async () => null),
    translateHTML: vi.fn(async (text: string) => text),
}))
vi.mock('src/ts/parser/parser.svelte', () => ({
    ParseMarkdown: vi.fn(async (s: string) => `<p>${s}</p>`),
    addMetadataToElement: (s: string) => s,
    trimMarkdown: (s: string) => s,
    resolveInlayPlaceholders: vi.fn(),
}))
vi.mock('src/ts/util', () => ({ sleep: vi.fn() }))
vi.mock('src/ts/alert', () => ({ alertError: vi.fn() }))
vi.mock('src/ts/process/modules', () => ({
    getModules: () => [{ id: 'mod-a' }],
    getModuleAssets: () => [],
}))
vi.mock('src/ts/storage/database.svelte', () => ({
    getCurrentCharacter: () => ({
        chaId: 'char-1',
        chatPage: 0,
        chats: [{ id: 'room-1', scriptstate: {} }],
    }),
}))
vi.mock('src/ts/globalApi.svelte', () => ({}))
vi.mock('src/ts/process/generationState', () => ({ doingChat: {} }))

describe('WeightedCache & chatBodyRenderCache', () => {
    beforeEach(() => {
        clearChatBodyRenderCache()
        vi.clearAllMocks()
    })

    test('evicts oldest entry when capacity or byte limit is exceeded', () => {
        const cache = new WeightedCache<string>(100, 2, (v) => v.length * 2)
        cache.set('a', '12345')
        cache.set('b', '12345')
        expect(cache.get('a')).toBe('12345') // promotes 'a'
        cache.set('c', '12345')
        expect(cache.get('b')).toBeUndefined()
        expect(cache.get('a')).toBe('12345')
        expect(cache.get('c')).toBe('12345')
    })

    test('clearChatBodyRenderCache bumps epoch and clears stored entries', () => {
        const before = getChatBodyRenderCacheEpoch()
        storeChatBodyRenderCache('k1', { rawHtml: '<p>hi</p>', trimmedHtml: '<p>hi</p>', translated: false })
        expect(_chatBodyRenderCacheSizeForTest()).toBe(1)
        expect(peekChatBodyRenderCache('k1')?.trimmedHtml).toBe('<p>hi</p>')
        clearChatBodyRenderCache()
        expect(getChatBodyRenderCacheEpoch()).toBeGreaterThan(before)
        expect(_chatBodyRenderCacheSizeForTest()).toBe(0)
        expect(peekChatBodyRenderCache('k1')).toBeUndefined()
    })

    test('ChatBody re-mount hits synchronous cache with zero ParseMarkdown calls and no skeleton', async () => {
        const props = {
            character: { type: 'simple' as const, chaId: 'char-1', customscript: [] },
            idx: 3,
            msgDisplay: 'Already viewed message',
            role: 'char',
            translated: false,
            translating: false,
            retranslate: false,
            modelShortName: '',
            isStreaming: false,
        }

        // 1st mount: cold cache → parses once via ParseMarkdown
        const firstTarget = document.createElement('div')
        const firstView = mount(ChatBody, { target: firstTarget, props })
        try {
            await vi.waitFor(() => {
                expect(firstTarget.innerHTML).toContain('<p>Already viewed message</p>')
            })
            expect(ParseMarkdown).toHaveBeenCalledTimes(1)
        } finally {
            await unmount(firstView)
        }

        vi.mocked(ParseMarkdown).mockClear()

        // 2nd mount (simulating re-entering an already-viewed chat):
        // synchronous cache hit → renders immediately with NO skeleton and NO ParseMarkdown call!
        const secondTarget = document.createElement('div')
        const secondView = mount(ChatBody, { target: secondTarget, props })
        try {
            expect(secondTarget.querySelector('.risu-msg-skeleton')).toBeNull()
            expect(secondTarget.innerHTML).toContain('<p>Already viewed message</p>')
            await tick()
            expect(ParseMarkdown).not.toHaveBeenCalled()
        } finally {
            await unmount(secondView)
        }
    })
})
