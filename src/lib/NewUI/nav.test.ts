import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    closeTopLayerFromShell,
    hasOpenShellLayers,
    nuState,
    parseInspectorTab,
    setNavCollapsed,
    startBackHandling,
    stopBackHandling,
    syncLayer,
    toggleNavCollapsed,
} from './nav.svelte'

describe('NewUI nav layer stack & Android back integration', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        startBackHandling()
    })

    afterEach(() => {
        stopBackHandling()
        vi.useRealTimers()
        vi.restoreAllMocks()
    })

    it('validates inspector tab preferences with chats fallback', () => {
        expect(parseInspectorTab(null)).toBe('chats')
        expect(parseInspectorTab('bogus')).toBe('chats')
        expect(parseInspectorTab('settings')).toBe('settings')
        expect(parseInspectorTab('modules')).toBe('modules')
        expect(parseInspectorTab('plugins')).toBe('plugins')
    })

    it('closes topmost layer on browser popstate in LIFO order', () => {
        const closed: string[] = []
        syncLayer('chat', true, () => closed.push('chat'))
        syncLayer('inspector', true, () => closed.push('inspector'))
        syncLayer('modelPopup', true, () => closed.push('modelPopup'))

        expect(hasOpenShellLayers()).toBe(true)

        window.dispatchEvent(new PopStateEvent('popstate'))
        expect(closed).toEqual(['modelPopup'])

        window.dispatchEvent(new PopStateEvent('popstate'))
        expect(closed).toEqual(['modelPopup', 'inspector'])

        window.dispatchEvent(new PopStateEvent('popstate'))
        expect(closed).toEqual(['modelPopup', 'inspector', 'chat'])
        expect(hasOpenShellLayers()).toBe(false)
    })

    it('handles Android shell back press even if history.back emits no popstate', () => {
        vi.spyOn(history, 'back').mockImplementation(() => {})
        const closed: string[] = []
        syncLayer('chat', true, () => closed.push('chat'))
        syncLayer('inspector', true, () => closed.push('inspector'))

        expect(closeTopLayerFromShell()).toBe(true)
        vi.advanceTimersByTime(300)
        expect(closed).toEqual(['inspector'])

        expect(closeTopLayerFromShell()).toBe(true)
        vi.advanceTimersByTime(300)
        expect(closed).toEqual(['inspector', 'chat'])

        // No layers left -> returns false so Android host can show exit prompt
        expect(closeTopLayerFromShell()).toBe(false)
    })

    it('does not invoke close callback when a layer is closed programmatically', () => {
        vi.spyOn(history, 'go').mockImplementation(() => {})
        const closed: string[] = []
        syncLayer('chat', true, () => closed.push('chat'))
        syncLayer('inspector', true, () => closed.push('inspector'))

        syncLayer('inspector', false, () => closed.push('inspector'))
        expect(closed).toEqual([])
        expect(hasOpenShellLayers()).toBe(true)

        syncLayer('chat', false, () => closed.push('chat'))
        expect(closed).toEqual([])
        expect(hasOpenShellLayers()).toBe(false)
    })

    it('skips settingsSubpage layer on direct shortcut entry so Back returns immediately', () => {
        vi.spyOn(history, 'back').mockImplementation(() => {})
        const events: string[] = []

        // User is on phone Characters tab, taps Persona shortcut directly (settingsDirectEntry = true)
        syncLayer('mobileChars', true, () => events.push('close:mobileChars'))
        syncLayer('settings', true, () => events.push('close:settings'))
        syncLayer('settingsSubpage', false, () => events.push('close:settingsSubpage'))

        expect(closeTopLayerFromShell()).toBe(true)
        vi.advanceTimersByTime(300)
        expect(events).toEqual(['close:settings'])
    })

    it('steps back to settings menu first when opened from Settings tab on narrow phone', () => {
        vi.spyOn(history, 'back').mockImplementation(() => {})
        const events: string[] = []

        // User opened Settings menu (-1), then tapped a subpage (settingsDirectEntry = false)
        syncLayer('settings', true, () => events.push('close:settings'))
        syncLayer('settingsSubpage', true, () => events.push('close:settingsSubpage'))

        expect(closeTopLayerFromShell()).toBe(true)
        vi.advanceTimersByTime(300)
        expect(events).toEqual(['close:settingsSubpage'])

        expect(closeTopLayerFromShell()).toBe(true)
        vi.advanceTimersByTime(300)
        expect(events).toEqual(['close:settingsSubpage', 'close:settings'])
    })

    it('keeps the layer opened above one that closes in the same update', () => {
        vi.spyOn(history, 'back').mockImplementation(() => {})
        const events: string[] = []

        // Settings picked from the drawer: the new layer is pushed before the drawer's is released.
        syncLayer('nav', true, () => events.push('close:nav'))
        syncLayer('settings', true, () => events.push('close:settings'))
        syncLayer('nav', false, () => events.push('close:nav'))

        expect(closeTopLayerFromShell()).toBe(true)
        vi.advanceTimersByTime(300)
        expect(events).toEqual(['close:settings'])
    })

    it('drops the history entries of layers closed together in a single traversal', async () => {
        const go = vi.spyOn(history, 'go').mockImplementation(() => {})
        syncLayer('settings', true, () => {})
        syncLayer('settingsSubpage', true, () => {})

        syncLayer('settings', false, () => {})
        syncLayer('settingsSubpage', false, () => {})
        await Promise.resolve()

        expect(go.mock.calls).toEqual([[-2]])
        expect(hasOpenShellLayers()).toBe(false)
    })

    it('persists wide-mode left panel collapse state via localStorage', () => {
        setNavCollapsed(false)
        expect(nuState.navCollapsed).toBe(false)
        toggleNavCollapsed()
        expect(nuState.navCollapsed).toBe(true)
        expect(localStorage.getItem('pocketrisu-newui-navCollapsed')).toBe('collapsed')
        toggleNavCollapsed()
        expect(nuState.navCollapsed).toBe(false)
        expect(localStorage.getItem('pocketrisu-newui-navCollapsed')).toBe('open')
    })
})
