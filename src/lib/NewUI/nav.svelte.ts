// Device-local view state and back-navigation layer stack for the responsive
// mobile/foldable shell (benchmarked after RisuPost NewUI).
// Real app state (selectedCharID, settingsOpen, DBState) stays in shared stores.

import { keepChatReadingPosition } from './navRail'

const PREF_PREFIX = 'pocketrisu-newui-'

export type MobileTab = 'home' | 'characters'

/** Chat panel tabs, left to right. */
export const INSPECTOR_TABS = ['settings', 'chats', 'character', 'modules', 'plugins'] as const
export type InspectorTab = (typeof INSPECTOR_TABS)[number]

export function parseInspectorTab(saved: string | null | undefined): InspectorTab {
    return (INSPECTOR_TABS as readonly string[]).includes(saved ?? '') ? (saved as InspectorTab) : 'chats'
}

export function readPref(key: string, fallback: string): string {
    try {
        return localStorage.getItem(PREF_PREFIX + key) ?? fallback
    } catch {
        return fallback
    }
}

export function writePref(key: string, value: string) {
    try {
        localStorage.setItem(PREF_PREFIX + key, value)
    } catch {
        // Layout preferences are best-effort; ignore storage failures.
    }
}

export const nuState = $state({
    /** Phone-width (< 720px) bottom tab when no character is open. */
    mobileTab: 'home' as MobileTab,
    /** Character editor expanded to cover the chat area. */
    charEdit: false,
    /** Docked right-hand chat panel preference on wide viewports (>= 1280px). */
    inspectorOpen: readPref('inspector', 'open') === 'open',
    inspectorTab: parseInspectorTab(readPref('inspectorTab', 'chats')),
    /** Counter bumped to ask ChatView to reveal its panel (docked or floating). */
    inspectorRequest: 0,
    /** Character list drawer on narrow viewports (720-1023px). */
    navOpen: false,
    /** Wide viewports (>= 1024px): collapse/hide the docked left navigator. Remembered per device. */
    navCollapsed: readPref('navCollapsed', 'open') === 'collapsed',
    /** True when settings opened directly onto a subpage (e.g. Persona/Modules/Plugins shortcut)
     *  rather than via the Settings category menu, so Back closes settings immediately. */
    settingsDirectEntry: false,
})

export function setNavCollapsed(collapsed: boolean) {
    if (nuState.navCollapsed === collapsed) return
    keepChatReadingPosition(() => {
        nuState.navCollapsed = collapsed
    })
    writePref('navCollapsed', collapsed ? 'collapsed' : 'open')
}

export function toggleNavCollapsed() {
    setNavCollapsed(!nuState.navCollapsed)
}

// ─── Back-navigation layer stack ───────────────────────────────────────────
// Each open shell layer owns a history entry so browser back gestures and the
// Android back button (via bridge.js -> window.__risupostBack) close the
// topmost layer first without accidentally leaving the app.

type Layer = { id: string; close: () => void }
const layers: Layer[] = []
let ignorePops = 0

const SHELL_BACK_WAIT_MS = 280
const LATE_POP_WINDOW_MS = 1000

let pendingShellBacks = 0
let shellBackTimer: ReturnType<typeof setTimeout> | null = null
let latePops = 0
let latePopsUntil = 0
let staleEntries = 0

function armShellBackTimer() {
    if (shellBackTimer !== null) clearTimeout(shellBackTimer)
    shellBackTimer = null
    if (pendingShellBacks > 0) {
        shellBackTimer = setTimeout(onShellBackTimeout, SHELL_BACK_WAIT_MS)
    }
}

function expectLatePops(count: number) {
    if (count <= 0) return
    latePops += count
    latePopsUntil = Date.now() + LATE_POP_WINDOW_MS
}

function onShellBackTimeout() {
    shellBackTimer = null
    const count = pendingShellBacks
    pendingShellBacks = 0
    for (let i = 0; i < count; i++) {
        layers.pop()?.close()
    }
    expectLatePops(count)
}

function onPopState() {
    if (ignorePops > 0) {
        ignorePops--
        return
    }
    if (latePops > 0) {
        if (Date.now() <= latePopsUntil) {
            latePops--
            return
        }
        latePops = 0
    }
    if (pendingShellBacks > 0) {
        pendingShellBacks--
        armShellBackTimer()
    }
    const top = layers.pop()
    top?.close()
}

// History entries of layers the app closed itself are dropped in one traversal
// per tick: browsers may merge back-to-back history.go() calls into one.
function dropHistoryEntry() {
    if (staleEntries++ > 0) return
    queueMicrotask(() => {
        const count = staleEntries
        staleEntries = 0
        if (count === 0) return
        ignorePops += 1
        try {
            history.go(-count)
        } catch {
            ignorePops -= 1
        }
    })
}

let listening = false

export function startBackHandling() {
    if (listening || typeof window === 'undefined') return
    listening = true
    window.addEventListener('popstate', onPopState)
}

export function stopBackHandling() {
    if (!listening) return
    listening = false
    window.removeEventListener('popstate', onPopState)
    layers.length = 0
    pendingShellBacks = 0
    armShellBackTimer()
    latePops = 0
    ignorePops = 0
    staleEntries = 0
}

export function hasOpenShellLayers(): boolean {
    return layers.length - pendingShellBacks > 0
}

/**
 * Invoked by Android bridge (`window.__risupostBack`).
 * Closes the topmost shell layer via history.back() (with a short fallback timer
 * in case history cannot walk back). Returns false when no shell layer is open
 * so the native host can prompt to exit.
 */
export function closeTopLayerFromShell(): boolean {
    if (!listening || layers.length - pendingShellBacks <= 0) return false
    pendingShellBacks++
    try {
        history.back()
    } catch {
        // Fallback timer closes the layer cleanly.
    }
    armShellBackTimer()
    return true
}

/** Synchronize one shell layer with browser history. Call inside an $effect. */
export function syncLayer(id: string, isOpen: boolean, close: () => void) {
    const index = layers.findIndex((l) => l.id === id)
    if (isOpen && index === -1) {
        layers.push({ id, close })
        try {
            history.pushState({ nuLayer: id }, '')
        } catch {
            // No history API available.
        }
    } else if (!isOpen && index !== -1) {
        // Drop only this layer. One opened above it in the same update (e.g.
        // Settings picked from the drawer as it closes) keeps its way back.
        const coveredByShellBack = index >= layers.length - pendingShellBacks
        layers.splice(index, 1)
        if (coveredByShellBack) {
            pendingShellBacks--
            armShellBackTimer()
            expectLatePops(1)
        } else {
            dropHistoryEntry()
        }
    }
}
