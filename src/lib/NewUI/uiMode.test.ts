import { beforeEach, describe, expect, it } from 'vitest'
import {
    UI_MODE_KEY,
    parseUiModePreference,
    resolveUiMode,
    setUiModePreference,
    uiMode,
} from './uiMode.svelte'

describe('NewUI uiMode per-device preference', () => {
    beforeEach(() => {
        localStorage.clear()
        setUiModePreference('auto')
    })

    it('parses stored preferences with safe fallback to auto', () => {
        expect(parseUiModePreference(null)).toBe('auto')
        expect(parseUiModePreference(undefined)).toBe('auto')
        expect(parseUiModePreference('unknown')).toBe('auto')
        expect(parseUiModePreference('auto')).toBe('auto')
        expect(parseUiModePreference('new')).toBe('new')
        expect(parseUiModePreference('classic')).toBe('classic')
    })

    it('resolves auto to new on mobile/RisuFold devices and classic on PC', () => {
        expect(resolveUiMode('auto', true)).toBe('new')
        expect(resolveUiMode('auto', false)).toBe('classic')
        expect(resolveUiMode('new', false)).toBe('new')
        expect(resolveUiMode('classic', true)).toBe('classic')
    })

    it('persists explicit device choice in localStorage', () => {
        setUiModePreference('new')
        expect(localStorage.getItem(UI_MODE_KEY)).toBe('new')
        expect(uiMode.preference).toBe('new')
        expect(uiMode.effective).toBe('new')

        setUiModePreference('classic')
        expect(localStorage.getItem(UI_MODE_KEY)).toBe('classic')
        expect(uiMode.preference).toBe('classic')
        expect(uiMode.effective).toBe('classic')
    })
})
