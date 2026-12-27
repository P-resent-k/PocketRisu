// Per-device UI shell preference: Classic PocketRisu layout or the new
// responsive shell benchmarked after RisuPost NewUI.
// Stored strictly in device-local localStorage (never in database.bin).

import { isMobile } from 'src/ts/platform'

export type UiModePreference = 'auto' | 'new' | 'classic'
export type UiMode = 'new' | 'classic'

export const UI_MODE_KEY = 'pocketrisu-ui-mode'

export function isRisuFoldApp(): boolean {
    if (typeof window === 'undefined') return false
    const w = window as unknown as { __risuFoldApp?: { getState?: unknown } }
    return typeof w.__risuFoldApp?.getState === 'function'
}

/**
 * Default policy when preference is 'auto':
 * - RisuFold Android app or mobile/touch browser -> 'new'
 * - Desktop / PC browser -> 'classic'
 */
export function isNewUiDefaultDevice(): boolean {
    if (typeof window === 'undefined') return false
    if (isRisuFoldApp()) return true
    if (isMobile) return true
    try {
        if (window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth < 1024) {
            return true
        }
    } catch {
        // ignore matchMedia failures in test environments
    }
    return false
}

export function parseUiModePreference(stored: string | null | undefined): UiModePreference {
    if (stored === 'new' || stored === 'classic' || stored === 'auto') return stored
    return 'auto'
}

export function resolveUiMode(pref: UiModePreference, defaultNew = isNewUiDefaultDevice()): UiMode {
    if (pref === 'new') return 'new'
    if (pref === 'classic') return 'classic'
    return defaultNew ? 'new' : 'classic'
}

function readPreference(): UiModePreference {
    try {
        return parseUiModePreference(localStorage.getItem(UI_MODE_KEY))
    } catch {
        return 'auto'
    }
}

const initialPreference = readPreference()

export const uiMode = $state<{
    preference: UiModePreference
    effective: UiMode
}>({
    preference: initialPreference,
    effective: resolveUiMode(initialPreference),
})

export function setUiModePreference(pref: UiModePreference) {
    uiMode.preference = pref
    uiMode.effective = resolveUiMode(pref)
    try {
        localStorage.setItem(UI_MODE_KEY, pref)
    } catch {
        // Private window or blocked storage: keep in-memory choice for this session.
    }
}

export function refreshUiModeDefault() {
    uiMode.effective = resolveUiMode(uiMode.preference)
}
