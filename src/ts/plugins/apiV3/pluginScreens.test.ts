import { afterEach, describe, expect, it } from 'vitest'
import { closeTopPluginScreen, fullscreenPluginFrames } from './pluginScreens'

describe('fullscreen plugin screens', () => {
    afterEach(() => {
        fullscreenPluginFrames.clear()
        document.body.replaceChildren()
    })

    it('hides the frame painted on top, not the one shown last', () => {
        const [lower, upper] = [0, 1].map(() => document.body.appendChild(document.createElement('iframe')))
        fullscreenPluginFrames.add(upper)
        fullscreenPluginFrames.add(lower)

        expect(closeTopPluginScreen()).toBe(true)
        expect(upper.style.display).toBe('none')
        expect(lower.style.display).toBe('')

        expect(closeTopPluginScreen()).toBe(true)
        expect(closeTopPluginScreen()).toBe(false)
    })
})
