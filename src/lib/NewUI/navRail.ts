// Helpers for folding the wide-mode navigator into its 56px icon rail while
// keeping the current chat reading position anchored.

/**
 * Folding the navigator changes the chat column's width, so message text
 * rewraps. Measure the topmost visible message before the toggle and correct
 * the scroller once on the next frame so the reader's spot stays put.
 */
export function keepChatReadingPosition(
    change: () => void,
    root: ParentNode | null = typeof document !== 'undefined' ? document : null
): void {
    const host = root?.querySelector?.('.nu-chat-host') as HTMLElement | null
    const first = host?.querySelector('.risu-chat[data-chat-index]') as HTMLElement | null
    let scroller: HTMLElement | null = first?.parentElement ?? null
    while (
        scroller &&
        scroller !== host &&
        !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))
    ) {
        scroller = scroller.parentElement
    }
    if (!host || !scroller || scroller === host) {
        change()
        return
    }
    const box = scroller.getBoundingClientRect()
    const anchor = [...scroller.querySelectorAll<HTMLElement>('.risu-chat[data-chat-index]')]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.bottom > box.top && r.top < box.bottom)
        .sort((a, b) => a.r.top - b.r.top)[0]
    change()
    if (!anchor) return
    const before = anchor.r.top
    const sc = scroller
    requestAnimationFrame(() => {
        if (!anchor.el.isConnected) return
        const delta = anchor.el.getBoundingClientRect().top - before
        if (Math.abs(delta) >= 1) sc.scrollTop += delta
    })
}
