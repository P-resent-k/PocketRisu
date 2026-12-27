// Cache the user's resolved font-family and @import/@font-face rules from
// customCSS in device-local localStorage so index.html can restore them at t=0
// (eliminating late font loading and fallback flashes during boot).

export const BOOT_FONT_CACHE_KEY = 'pocketrisu-boot-font'
const MAX_CACHED_FONT_CSS_CHARS = 32_768

export interface BootFontCache {
    family: string
    css: string
}

/**
 * Extract only @import and @font-face declarations from user customCSS.
 * Emits @import rules first (required by CSS syntax), followed by @font-face blocks.
 */
export function extractBootFontCss(customCss: string | null | undefined): string {
    if (!customCss) return ''
    // Strip CSS block comments before scanning.
    const cleaned = customCss.replace(/\/\*[\s\S]*?\*\//g, '')
    const imports: string[] = []
    const fontFaces: string[] = []

    // Match @import ...; (allowing quoted URLs with semicolons inside quotes).
    const importRe = /@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;/gi
    let m: RegExpExecArray | null
    while ((m = importRe.exec(cleaned)) !== null) {
        imports.push(m[0].trim())
    }

    // Match @font-face { ... } blocks (no nested braces inside @font-face).
    const fontFaceRe = /@font-face\s*\{[^{}]*\}/gi
    while ((m = fontFaceRe.exec(cleaned)) !== null) {
        // Skip huge inline base64 font blobs so localStorage stays lightweight.
        if (m[0].length <= 8192) {
            fontFaces.push(m[0].trim())
        }
    }

    const combined = [...imports, ...fontFaces].join('\n')
    if (combined.length > MAX_CACHED_FONT_CSS_CHARS) {
        return imports.join('\n').slice(0, MAX_CACHED_FONT_CSS_CHARS)
    }
    return combined
}

export function saveBootFontCache(family: string, customCss: string | null | undefined): void {
    try {
        const payload: BootFontCache = {
            family: family || '',
            css: extractBootFontCss(customCss),
        }
        localStorage.setItem(BOOT_FONT_CACHE_KEY, JSON.stringify(payload))
    } catch {
        // Best-effort boot optimization; ignore storage quota/privacy failures.
    }
}

export function clearBootFontStyleElement(immediate = false): void {
    if (typeof document === 'undefined') return
    const remove = () => document.getElementById('boot-font-css')?.remove()
    if (immediate) {
        remove()
        return
    }
    const ready = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts?.ready
    if (ready && typeof ready.then === 'function') {
        void ready.then(() => setTimeout(remove, 150), remove)
    } else {
        setTimeout(remove, 150)
    }
}
