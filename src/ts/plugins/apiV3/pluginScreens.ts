import { SvelteSet } from 'svelte/reactivity'

/** Plugin iframes currently shown fullscreen (showContainer until hideContainer). */
export const fullscreenPluginFrames = new SvelteSet<HTMLIFrameElement>()

/** Hides the frame painted on top, as its hideContainer() would. */
export function closeTopPluginScreen(): boolean {
    let top: HTMLIFrameElement | null = null
    // The frames share a z-index, so the last one in the document is on top.
    for (const frame of fullscreenPluginFrames) {
        if (!frame.isConnected) continue
        if (!top || top.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING) top = frame
    }
    if (!top) return false
    top.style.display = 'none'
    fullscreenPluginFrames.delete(top)
    return true
}
