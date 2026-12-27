import { afterEach, describe, expect, test, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import RisuFoldAppSettings, { type RisuFoldAppState } from './RisuFoldAppSettings.svelte'

function createMockBridge(initial: Partial<RisuFoldAppState> = {}) {
    let state: RisuFoldAppState = {
        versionName: '2.0.0',
        activeServerUrl: 'https://risu.example.com',
        keepAliveEnabled: true,
        nowBarLiveEnabled: true,
        nowBarAvatarEnabled: true,
        replyAlertsEnabled: true,
        desktopModeEnabled: false,
        textZoomPercent: 100,
        hasNotificationPermission: true,
        canPostPromotedNowBar: true,
        isBatteryOptimizationIgnored: true,
        isKeepAliveServiceRunning: true,
        ...initial,
    }
    const listeners = new Set<(s: RisuFoldAppState) => void>()
    const bridge = {
        getState: vi.fn(() => state),
        subscribe: vi.fn((fn: (s: RisuFoldAppState) => void) => {
            listeners.add(fn)
            return () => listeners.delete(fn)
        }),
        requestState: vi.fn(),
        setPref: vi.fn(),
        openNativeSettings: vi.fn(),
        testNowBar: vi.fn(),
        reloadPage: vi.fn(),
        emit(patch: Partial<RisuFoldAppState>) {
            state = { ...state, ...patch }
            for (const fn of listeners) fn(state)
        },
    }
    return bridge
}

describe('RisuFoldAppSettings', () => {
    let target: HTMLElement | null = null
    let instance: ReturnType<typeof mount> | null = null

    afterEach(() => {
        if (instance) {
            unmount(instance)
            instance = null
        }
        if (target) {
            target.remove()
            target = null
        }
        delete (window as any).__risuFoldApp
    })

    test('renders nothing on normal browsers without __risuFoldApp', () => {
        target = document.createElement('div')
        document.body.appendChild(target)
        instance = mount(RisuFoldAppSettings, { target })
        flushSync()
        expect(target.textContent?.trim()).toBe('')
    })

    test('renders native toggles and forwards actions when running inside RisuFold', () => {
        const bridge = createMockBridge()
        ;(window as any).__risuFoldApp = bridge

        target = document.createElement('div')
        document.body.appendChild(target)
        instance = mount(RisuFoldAppSettings, { target })
        flushSync()

        expect(bridge.requestState).toHaveBeenCalledTimes(1)
        expect(target.textContent).toContain('RisuFold 앱 (Android)')
        expect(target.textContent).toContain('risu.example.com')
        expect(target.textContent).toContain('100%')

        const buttons = Array.from(target.querySelectorAll('button'))
        const plusBtn = buttons.find((b) => b.textContent?.trim() === '+')
        const nativeSettingsBtn = buttons.find((b) => b.textContent?.includes('서버·권한·고급 설정 열기'))
        const testNowBarBtn = buttons.find((b) => b.textContent?.includes('Now Bar 테스트'))
        const reloadBtn = buttons.find((b) => b.textContent?.includes('새로고침'))

        plusBtn?.click()
        flushSync()
        expect(bridge.setPref).toHaveBeenCalledWith('textZoomPercent', 105)
        expect(target.textContent).toContain('105%')

        nativeSettingsBtn?.click()
        testNowBarBtn?.click()
        reloadBtn?.click()
        expect(bridge.openNativeSettings).toHaveBeenCalledTimes(1)
        expect(bridge.testNowBar).toHaveBeenCalledTimes(1)
        expect(bridge.reloadPage).toHaveBeenCalledTimes(1)

        // Native state push updates UI reactively
        bridge.emit({ textZoomPercent: 120, canPostPromotedNowBar: false })
        flushSync()
        expect(target.textContent).toContain('120%')
        expect(target.textContent).toContain('일반 알림')
    })
})
