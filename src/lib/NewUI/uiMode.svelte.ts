// Per-device UI shell preference: New responsive shell (default on PC and
// mobile, benchmarked after RisuPost NewUI) or Classic PocketRisu layout.
// Stored strictly in device-local localStorage (never in database.bin).

export type UiModePreference = 'new' | 'classic'
export type UiMode = 'new' | 'classic'

export const UI_MODE_KEY = 'pocketrisu-ui-mode'

/**
 * Only an explicit 'classic' keeps Classic UI; any unset/legacy 'auto' or
 * unknown value resolves to the new responsive shell on both PC and mobile.
 */
export function parseUiModePreference(stored: string | null | undefined): UiModePreference {
    return stored === 'classic' ? 'classic' : 'new'
}

export function resolveUiMode(pref: UiModePreference): UiMode {
    return pref === 'classic' ? 'classic' : 'new'
}

function readPreference(): UiModePreference {
    try {
        return parseUiModePreference(localStorage.getItem(UI_MODE_KEY))
    } catch {
        return 'new'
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
