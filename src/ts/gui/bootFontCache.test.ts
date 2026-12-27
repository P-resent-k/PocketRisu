import { describe, expect, it } from 'vitest'
import { extractBootFontCss } from './bootFontCache'

describe('extractBootFontCss', () => {
    it('extracts @import and @font-face rules while ignoring regular layout rules', () => {
        const css = `
            /* comment with @font-face { font-family: Ignored; } */
            body { background: red; }
            @font-face {
                font-family: 'Pretendard';
                src: url('https://cdn.example.com/pretendard.woff2') format('woff2');
                font-display: swap;
            }
            @import url("https://fonts.googleapis.com/css2?family=Noto+Sans+KR&display=swap");
            .chattext { color: white; }
        `
        const out = extractBootFontCss(css)
        expect(out.startsWith('@import url("https://fonts.googleapis.com/css2?family=Noto+Sans+KR&display=swap");')).toBe(true)
        expect(out).toContain("font-family: 'Pretendard'")
        expect(out).not.toContain('background: red')
        expect(out).not.toContain('.chattext')
        expect(out).not.toContain('Ignored')
    })

    it('skips oversized inline base64 @font-face blocks', () => {
        const hugeBase64 = 'A'.repeat(9000)
        const css = `@font-face { font-family: 'Huge'; src: url(data:font/woff2;base64,${hugeBase64}); }`
        expect(extractBootFontCss(css)).toBe('')
    })

    it('returns empty string for empty or null input', () => {
        expect(extractBootFontCss('')).toBe('')
        expect(extractBootFontCss(null)).toBe('')
        expect(extractBootFontCss(undefined)).toBe('')
    })
})
