// Skip layout/paint work for chat messages far from the viewport using
// `content-visibility: auto` + measured `contain-intrinsic-block-size`.
//
// Containment is applied ONLY to containers at least ~1 viewport away from the
// visible scroller window (IntersectionObserver) and removed before they scroll
// near. The DOM stays intact for plugins, custom CSS, find-in-page, and scroll
// positioning. Never skips the newest message, held jump targets, or messages
// containing fixed/sticky/uncontained-absolute elements.
//
// localStorage `pocketrisu-chat-skip-offscreen`: 'off' disables, 'measured'
// only skips messages after their first layout measurement.

export const SKIP_STORAGE_KEY = 'pocketrisu-chat-skip-offscreen'
export const ESTIMATED_HEIGHT_PX = 600

const NEAR_MARGIN_DESKTOP = '100% 0px 100% 0px'
const NEAR_MARGIN_MOBILE = '65% 0px 65% 0px'
function nearMargin(): string {
    if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 720) {
        return NEAR_MARGIN_MOBILE
    }
    return NEAR_MARGIN_DESKTOP
}

const SETTLE_MS = 300
const SETTLE_MAX_MS = 1500
const SKIP_ATTR = 'data-offscreen-skip'
const MAX_ABSOLUTE_CHECKS = 300

export type OffscreenSkipMode = 'off' | 'measured' | 'estimate'

export function readSkipMode(): OffscreenSkipMode {
    try {
        if (typeof CSS === 'undefined' || !CSS.supports?.('content-visibility', 'auto')) return 'off'
        if (typeof IntersectionObserver === 'undefined' || typeof ResizeObserver === 'undefined') return 'off'
        const v = localStorage.getItem(SKIP_STORAGE_KEY)
        return v === 'off' ? 'off' : v === 'measured' ? 'measured' : 'estimate'
    } catch {
        return 'estimate'
    }
}

const PINNED_DECL = /position\s*:\s*(?:-webkit-)?(?:fixed|sticky)\b/i
const ABSOLUTE_DECL = /position\s*:\s*absolute\b/i
const PSEUDO_ELEMENT = /::?(?:before|after|first-line|first-letter|marker|placeholder|selection|backdrop|file-selector-button|cue|-webkit-[\w-]+|-moz-[\w-]+)\b|::(?:part|slotted|highlight)\([^)]*\)/gi
const POSITIONED = new Set(['relative', 'absolute', 'fixed', 'sticky', '-webkit-sticky'])
const STATE_PSEUDO = /:(?:hover|focus-within|focus-visible|focus|active|target|visited|link|any-link|checked|indeterminate|open|popover-open|modal|fullscreen|placeholder-shown|autofill|-webkit-autofill)\b/gi

export function matchableSelector(selector: string): string {
    const parts = selector.split(',').map((part) => {
        let s = part.replace(PSEUDO_ELEMENT, '').replace(STATE_PSEUDO, '').trim()
        if (s === '') s = '*'
        else if (/[>+~]$/.test(s)) s += ' *'
        return s
    })
    return parts.join(', ')
}

interface PositionRules { pinned: Set<string>; absolute: Set<string> }
let rules: PositionRules = { pinned: new Set(), absolute: new Set() }
let cachedSheets: WeakRef<CSSStyleSheet>[] | undefined
let rulesCheckedAt = 0

function collectPositionRules(): PositionRules {
    if (typeof document === 'undefined') return rules
    const t = performance.now()
    const sheets = document.styleSheets
    if (cachedSheets && t - rulesCheckedAt < 500 && cachedSheets.length === sheets.length &&
        cachedSheets.every((s, i) => s.deref() === sheets[i])) return rules
    rulesCheckedAt = t
    cachedSheets = typeof WeakRef === 'undefined' ? undefined : Array.from(sheets, (s) => new WeakRef(s))
    const next: PositionRules = { pinned: new Set(), absolute: new Set() }
    const seen = new Set<CSSStyleSheet>()
    const walkSheet = (sheet: CSSStyleSheet | null) => {
        if (!sheet || seen.has(sheet)) return
        seen.add(sheet)
        try { walk(sheet.cssRules) } catch { /* cross-origin sheet */ }
    }
    const walk = (list: CSSRuleList) => {
        for (const rule of Array.from(list)) {
            const imported = (rule as CSSImportRule).styleSheet
            if (imported) { walkSheet(imported); continue }
            const style = (rule as CSSStyleRule).style
            const selector = (rule as CSSStyleRule).selectorText
            if (style && selector) {
                const pos = style.getPropertyValue('position').trim().toLowerCase()
                if (pos === 'fixed' || pos === 'sticky' || pos === '-webkit-sticky') next.pinned.add(matchableSelector(selector))
                else if (pos === 'absolute') next.absolute.add(matchableSelector(selector))
            }
            const nested = (rule as CSSGroupingRule).cssRules
            if (nested && nested.length) walk(nested)
        }
    }
    for (const s of Array.from(sheets)) walkSheet(s)
    rules = next
    return rules
}

export function hasPinnedContent(el: Element): boolean {
    try {
        const absolute = new Set<Element>()
        for (const styled of Array.from(el.querySelectorAll('[style]'))) {
            const css = styled.getAttribute('style') ?? ''
            if (PINNED_DECL.test(css)) return true
            if (ABSOLUTE_DECL.test(css)) absolute.add(styled)
        }
        const { pinned, absolute: absoluteRules } = collectPositionRules()
        for (const selector of pinned) {
            try { if (el.querySelector(selector)) return true } catch { return true }
        }
        for (const selector of absoluteRules) {
            let found: NodeListOf<Element>
            try { found = el.querySelectorAll(selector) } catch { return true }
            for (const f of Array.from(found)) {
                absolute.add(f)
                if (absolute.size > MAX_ABSOLUTE_CHECKS) return true
            }
        }
        for (const a of absolute) {
            if (getComputedStyle(a).position !== 'absolute') continue
            let positionedInside = false
            for (let p = a.parentElement; p && p !== el; p = p.parentElement) {
                if (POSITIONED.has(getComputedStyle(p).position)) { positionedInside = true; break }
            }
            if (!positionedInside) return true
        }
        return false
    } catch {
        return true
    }
}

export interface OffscreenSkipper {
    observe(el: HTMLElement, mountedFar?: boolean): void
    unobserve(el: Element): void
    setNewest(el: Element | null): void
    hold(targets: Iterable<Element>): () => void
    heightOf(el: Element): number | undefined
    destroy(): void
}

function skip(el: HTMLElement, heightPx: number) {
    el.style.setProperty('contain-intrinsic-block-size', `auto ${Math.max(1, heightPx)}px`)
    el.style.setProperty('content-visibility', 'auto')
    el.setAttribute(SKIP_ATTR, '')
}

function unskip(el: Element) {
    if (!el.hasAttribute(SKIP_ATTR)) return
    const s = (el as HTMLElement).style
    s.removeProperty('content-visibility')
    s.removeProperty('contain-intrinsic-block-size')
    el.removeAttribute(SKIP_ATTR)
}

export function isSkipped(el: Element): boolean {
    return el.hasAttribute(SKIP_ATTR)
}

const NOOP_SKIPPER: OffscreenSkipper = {
    observe() {}, unobserve() {}, setNewest() {}, hold: () => () => {}, heightOf: () => undefined, destroy() {},
}

const registry = new Map<Element, OffscreenSkipper>()

export function createOffscreenSkipper(opts: { scroller: Element; mode?: OffscreenSkipMode; now?: () => number }): OffscreenSkipper {
    const mode = opts.mode ?? readSkipMode()
    if (mode === 'off') return NOOP_SKIPPER
    const now = opts.now ?? (() => performance.now())

    const heights = new WeakMap<Element, number>()
    const lastChange = new WeakMap<Element, number>()
    const since = new WeakMap<Element, number>()
    const changed = new WeakSet<Element>()
    const pinned = new WeakSet<Element>()
    const held = new Map<Element, number>()
    const near = new WeakSet<Element>()
    const farPending = new Set<HTMLElement>()
    const timers = new Set<ReturnType<typeof setTimeout>>()
    let newest: Element | null = null
    let retry: ReturnType<typeof setTimeout> | null = null

    const later = (fn: () => void, ms: number) => {
        const t = setTimeout(() => { timers.delete(t); fn() }, ms)
        timers.add(t)
    }
    const excluded = (el: Element) => el === newest || held.has(el) || pinned.has(el)
    const settled = (el: Element) => {
        const t = now()
        const changedAt = lastChange.get(el)
        if (changed.has(el) && changedAt !== undefined && t - changedAt >= SETTLE_MS) return true
        return t - (since.get(el) ?? t) >= SETTLE_MAX_MS
    }
    const checkPinned = (el: Element) => {
        if (pinned.has(el)) return true
        if (!hasPinnedContent(el)) return false
        pinned.add(el)
        unskip(el)
        return true
    }
    const trySkip = (el: HTMLElement) => {
        if (!el.isConnected || excluded(el) || near.has(el) || el.hasAttribute(SKIP_ATTR)) return
        const h = heights.get(el)
        if (!h || h <= 0 || checkPinned(el)) return
        skip(el, h)
    }
    const runPending = () => {
        retry = null
        for (const el of farPending) {
            if (!el.isConnected || near.has(el) || excluded(el)) { farPending.delete(el); continue }
            if (!settled(el)) continue
            farPending.delete(el)
            trySkip(el)
        }
        if (farPending.size > 0) retry = setTimeout(runPending, SETTLE_MS)
    }
    const wantSkip = (el: HTMLElement) => {
        if (settled(el)) { trySkip(el); return }
        farPending.add(el)
        if (!retry) retry = setTimeout(runPending, SETTLE_MS)
    }
    const release = (el: Element) => {
        unskip(el)
        since.set(el, now())
        changed.delete(el)
    }

    const ro = new ResizeObserver((entries) => {
        const t = now()
        for (const e of entries) {
            const h = e.borderBoxSize?.[0]?.blockSize ?? (e.target as HTMLElement).offsetHeight
            const prev = heights.get(e.target)
            if (e.target.hasAttribute(SKIP_ATTR)) continue
            heights.set(e.target, h)
            if (prev !== undefined && Math.abs(prev - h) > 0.5) {
                changed.add(e.target)
                lastChange.set(e.target, t)
            }
        }
    })
    const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
            const el = e.target as HTMLElement
            if (e.isIntersecting) {
                near.add(el)
                farPending.delete(el)
                if (el.hasAttribute(SKIP_ATTR)) release(el)
                continue
            }
            near.delete(el)
            if (excluded(el)) continue
            if (el.hasAttribute(SKIP_ATTR)) {
                checkPinned(el)
                continue
            }
            wantSkip(el)
        }
    }, { root: opts.scroller, rootMargin: nearMargin() })

    const recheckLater = (el: HTMLElement) => {
        later(() => { if (el.isConnected && el.hasAttribute(SKIP_ATTR)) checkPinned(el) }, 1500)
    }

    const skipper: OffscreenSkipper = {
        observe(el, mountedFar = false) {
            since.set(el, now())
            if (mountedFar && mode === 'estimate') {
                skip(el, ESTIMATED_HEIGHT_PX)
                recheckLater(el)
            }
            ro.observe(el)
            io.observe(el)
        },
        unobserve(el) {
            io.unobserve(el)
            ro.unobserve(el)
            farPending.delete(el as HTMLElement)
            held.delete(el)
            if (newest === el) newest = null
        },
        setNewest(el) {
            if (el === newest) return
            const prev = newest
            newest = el
            if (el && el.hasAttribute(SKIP_ATTR)) release(el)
            if (prev && prev.isConnected) { io.unobserve(prev); io.observe(prev) }
        },
        hold(targets) {
            const list = [...targets]
            for (const el of list) {
                held.set(el, (held.get(el) ?? 0) + 1)
                if (el.hasAttribute(SKIP_ATTR)) release(el)
            }
            let done = false
            return () => {
                if (done) return
                done = true
                for (const el of list) {
                    const n = (held.get(el) ?? 1) - 1
                    if (n > 0) { held.set(el, n); continue }
                    held.delete(el)
                    if (el.isConnected) { io.unobserve(el); io.observe(el) }
                }
            }
        },
        heightOf(el) {
            return heights.get(el)
        },
        destroy() {
            io.disconnect()
            ro.disconnect()
            for (const t of timers) clearTimeout(t)
            timers.clear()
            if (retry) clearTimeout(retry)
            retry = null
            farPending.clear()
            held.clear()
            registry.delete(opts.scroller)
        },
    }
    registry.set(opts.scroller, skipper)
    return skipper
}

export function revealMessage(target: Element, opts: { belowPx?: number; around?: number } = {}): () => void {
    const container = target.closest('.chat-message-container') ?? target
    let skipper: OffscreenSkipper | undefined
    for (let p = container.parentElement; p; p = p.parentElement) {
        skipper = registry.get(p)
        if (skipper) break
    }
    if (!skipper || !container.parentElement) return () => {}
    const around = opts.around ?? 3
    const belowPx = opts.belowPx ?? (typeof window !== 'undefined' ? window.innerHeight * 2 : 2000)
    const targets: Element[] = [container]
    let older = container.nextElementSibling
    for (let i = 0; i < around && older; i++, older = older.nextElementSibling) targets.push(older)
    let newer = container.previousElementSibling
    let below = 0
    for (let i = 0; newer && (i < around || below < belowPx) && i < 40; i++, newer = newer.previousElementSibling) {
        targets.push(newer)
        below += skipper.heightOf(newer) ?? ESTIMATED_HEIGHT_PX
    }
    return skipper.hold(targets)
}
