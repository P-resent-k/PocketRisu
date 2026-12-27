<script lang="ts">
    // In-place message skeleton displayed inside DefaultChatScreen while a
    // placeholder chat is hydrating from the server, replacing the full-screen
    // dark dimming overlay.
    import { loadingOverlayStore } from 'src/ts/stores.svelte'
    import { language } from 'src/lang'

    const blocks = [
        { role: 'char', nameW: '112px', lines: ['94%', '88%', '96%', '62%'] },
        { role: 'user', nameW: '76px', lines: ['78%', '46%'] },
        { role: 'char', nameW: '104px', lines: ['92%', '84%', '71%'] },
    ] as const
</script>

<div class="chat-skel-wrap" role="status" aria-busy="true" aria-label={language.loadingChatData}>
    <div class="chat-skel-list" aria-hidden="true">
        {#each blocks as block, i (i)}
            <div class="chat-skel-card" class:chat-skel-user={block.role === 'user'}>
                <div class="chat-skel-head">
                    <span class="chat-sk-box chat-skel-avatar"></span>
                    <div class="chat-skel-head-meta">
                        <span class="chat-sk-box" style={`width:${block.nameW};height:15px`}></span>
                        <span class="chat-sk-box" style="width:64px;height:11px"></span>
                    </div>
                </div>
                <div class="chat-skel-lines">
                    {#each block.lines as width, j (j)}
                        <span class="chat-sk-box" style={`width:${width};height:14px`}></span>
                    {/each}
                </div>
            </div>
        {/each}
    </div>

    {#if $loadingOverlayStore.active && $loadingOverlayStore.variant === 'chat' && $loadingOverlayStore.onCancel}
        <div class="chat-skel-cancel-wrap">
            <button
                type="button"
                class="chat-skel-cancel"
                onclick={() => $loadingOverlayStore.onCancel?.()}
            >
                {language.cancel}
            </button>
        </div>
    {/if}
</div>

<style>
    .chat-skel-wrap {
        width: 100%;
        flex: 1 0 auto;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        padding: 16px 16px 20px;
        box-sizing: border-box;
    }

    .chat-skel-list {
        width: 100%;
        max-width: var(--no-chat-max-width, 48rem);
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 14px;
    }

    .chat-skel-card {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        border-radius: 10px;
        background: var(--risu-theme-bgcolor, #202024);
        border: 1px solid color-mix(in srgb, var(--risu-theme-textcolor, #f4f4f5) 7%, transparent);
    }

    .chat-skel-user {
        background: color-mix(in srgb, var(--risu-theme-bgcolor, #202024) 94%, var(--risu-theme-textcolor, #f4f4f5));
    }

    .chat-skel-head {
        display: flex;
        align-items: center;
        gap: 12px;
    }

    .chat-skel-avatar {
        width: 40px;
        height: 40px;
        border-radius: 8px;
        flex-shrink: 0;
    }

    .chat-skel-head-meta {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .chat-skel-lines {
        display: flex;
        flex-direction: column;
        gap: 9px;
        padding-left: 2px;
    }

    .chat-sk-box {
        display: block;
        border-radius: 6px;
        background: color-mix(in srgb, var(--risu-theme-textcolor, #f4f4f5) 10%, transparent);
        animation: chat-sk-pulse 1.5s ease-in-out infinite;
    }

    .chat-skel-cancel-wrap {
        display: flex;
        justify-content: center;
        margin-top: 14px;
        opacity: 0;
        animation: chat-sk-reveal 200ms ease-out 1.2s forwards;
    }

    .chat-skel-cancel {
        padding: 6px 14px;
        font-size: 13px;
        color: var(--risu-theme-textcolor2, #a1a1aa);
        background: transparent;
        border: 1px solid color-mix(in srgb, var(--risu-theme-textcolor, #f4f4f5) 18%, transparent);
        border-radius: 8px;
        cursor: pointer;
    }
    .chat-skel-cancel:hover {
        color: var(--risu-theme-textcolor, #f4f4f5);
    }

    @keyframes chat-sk-pulse {
        0%, 100% { opacity: 0.42; }
        50% { opacity: 0.88; }
    }

    @keyframes chat-sk-reveal {
        to { opacity: 1; }
    }

    @media (prefers-reduced-motion: reduce) {
        .chat-sk-box { animation: none; opacity: 0.65; }
        .chat-skel-cancel-wrap { animation: none; opacity: 1; }
    }
</style>
