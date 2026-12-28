// Move a modal/overlay root directly under document.body so ancestor stacking
// contexts (z-index, isolation: isolate, overflow: hidden, transform) cannot
// trap or clip a fixed full-screen backdrop.
export function portalToBody(node: HTMLElement) {
    if (typeof document !== 'undefined' && document.body && node.parentNode !== document.body) {
        document.body.appendChild(node);
    }
    return {
        destroy() {
            if (node.isConnected) {
                node.remove();
            }
        },
    };
}
