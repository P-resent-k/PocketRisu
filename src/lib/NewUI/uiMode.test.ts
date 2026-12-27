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
        setUiModePreference('new')
    })

    it('defaults to new on all devices unless classic is explicitly stored', () => {
        expect(parseUiModePreference(null)).toBe('new')
        expect(parseUiModePreference(undefined)).toBe('new')
        expect(parseUiModePreference('auto')).toBe('new')
        expect(parseUiModePreference('unknown')).toBe('new')
        expect(parseUiModePreference('new')).toBe('new')
        expect(parseUiModePreference('classic')).toBe('classic')
    })

    it('resolves new vs classic cleanly', () => {
        expect(resolveUiMode('new')).toBe('new')
        expect(resolveUiMode('classic')).toBe('classic')
    })

    it('persists explicit device choice in localStorage', () => {
        setUiModePreference('classic')
        expect(localStorage.getItem(UI_MODE_KEY)).toBe('classic')
        expect(uiMode.preference).toBe('classic')
        expect(uiMode.effective).toBe('classic')

        setUiModePreference('new')
        expect(localStorage.getItem(UI_MODE_KEY)).toBe('new')
        expect(uiMode.preference).toBe('new')
        expect(uiMode.effective).toBe('new')
    })
})
