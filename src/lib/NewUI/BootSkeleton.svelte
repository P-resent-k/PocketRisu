<script lang="ts">
    // Initial boot skeleton matching the responsive Home shell geometry
    // (phone < 720px / narrow 720-1023px / wide >= 1024px) so boot transitions
    // directly into the Home screen without a jarring blank spinner screen.
    import { LoadingStatusState } from 'src/ts/stores.svelte'

    const navRows = [74, 62, 82, 58, 70, 66, 78]
    const recentRows = [
        { title: '62%', meta: '34%' },
        { title: '52%', meta: '28%' },
        { title: '70%', meta: '38%' },
        { title: '58%', meta: '30%' },
        { title: '66%', meta: '36%' },
        { title: '48%', meta: '26%' },
    ]
</script>

<div class="boot-skel" role="status" aria-busy="true" aria-label={LoadingStatusState.text || 'Loading PocketRisu'}>
    <aside class="boot-skel-nav" aria-hidden="true">
        <div class="boot-skel-nav-head">
            <span class="sk-box" style="width:20px;height:20px;border-radius:4px"></span>
            <span class="sk-box" style="width:88px;height:16px"></span>
        </div>
        <div class="boot-skel-nav-body">
            <span class="sk-box" style="width:100%;height:34px;margin-bottom:6px"></span>
            <span class="sk-box" style="width:100%;height:34px;margin-bottom:10px"></span>
            {#each navRows as widthPct, i (i)}
                <div class="boot-skel-nav-row">
                    <span class="sk-box" style="width:28px;height:28px;flex-shrink:0"></span>
                    <span class="sk-box" style={`width:${widthPct}%;height:14px`}></span>
                </div>
            {/each}
        </div>
    </aside>

    <div class="boot-skel-main">
        <header class="boot-skel-top" aria-hidden="true">
            <span class="sk-box" style="width:96px;height:18px"></span>
        </header>

        <div class="boot-skel-page" aria-hidden="true">
            <section class="boot-skel-section">
                <span class="sk-box" style="width:104px;height:24px"></span>
                <div class="boot-skel-continue">
                    <span class="sk-box" style="width:56px;height:56px;border-radius:8px;flex-shrink:0"></span>
                    <div class="boot-skel-continue-text">
                        <span class="sk-box" style="width:46%;height:18px"></span>
                        <span class="sk-box" style="width:32%;height:13px"></span>
                        <span class="sk-box" style="width:88%;height:14px;margin-top:2px"></span>
                        <span class="sk-box" style="width:68%;height:14px"></span>
                    </div>
                    <span class="sk-box boot-skel-cta"></span>
                </div>
            </section>

            <section class="boot-skel-section">
                <span class="sk-box" style="width:88px;height:20px"></span>
                <div class="boot-skel-grid">
                    {#each recentRows as row, i (i)}
                        <div class="boot-skel-recent-row">
                            <span class="sk-box" style="width:40px;height:40px;flex-shrink:0"></span>
                            <div class="boot-skel-recent-text">
                                <span class="sk-box" style={`width:${row.title};height:15px`}></span>
                                <span class="sk-box" style={`width:${row.meta};height:12px`}></span>
                            </div>
                        </div>
                    {/each}
                </div>
            </section>
        </div>

        {#if LoadingStatusState.text}
            <div class="boot-skel-status">
                <span>{LoadingStatusState.text}</span>
            </div>
        {/if}

        <nav class="boot-skel-tabbar" aria-hidden="true">
            <span class="sk-box" style="width:46px;height:28px"></span>
            <span class="sk-box" style="width:46px;height:28px"></span>
            <span class="sk-box" style="width:46px;height:28px"></span>
        </nav>
    </div>
</div>

<style>
    .boot-skel {
        --sk-bg-0: var(--risu-theme-darkbg, #18181b);
        --sk-bg-1: var(--risu-theme-bgcolor, #202024);
        --sk-bg-2: color-mix(in srgb, var(--sk-bg-1) 92%, var(--risu-theme-textcolor, #f4f4f5));
        --sk-line: color-mix(in srgb, var(--risu-theme-textcolor, #f4f4f5) 9%, transparent);
        --sk-fill: color-mix(in srgb, var(--risu-theme-textcolor, #f4f4f5) 10%, transparent);
        --sk-muted: color-mix(in srgb, var(--risu-theme-textcolor2, #a1a1aa) 80%, var(--risu-theme-textcolor, #f4f4f5));

        display: flex;
        width: 100%;
        height: 100%;
        background: var(--sk-bg-0);
        padding-top: env(safe-area-inset-top, 0px);
        padding-left: env(safe-area-inset-left, 0px);
        padding-right: env(safe-area-inset-right, 0px);
        box-sizing: border-box;
        overflow: hidden;
    }

    .boot-skel-nav {
        display: none;
        width: 272px;
        flex-shrink: 0;
        flex-direction: column;
        background: var(--sk-bg-0);
        border-right: 1px solid var(--sk-line);
    }
    .boot-skel-nav-head {
        height: 48px;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 16px;
        flex-shrink: 0;
    }
    .boot-skel-nav-body {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 8px 12px;
        overflow: hidden;
    }
    .boot-skel-nav-row {
        display: flex;
        align-items: center;
        gap: 10px;
        height: 36px;
    }

    .boot-skel-main {
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        background: var(--sk-bg-1);
        position: relative;
    }
    .boot-skel-top {
        height: 48px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        padding: 0 16px;
        border-bottom: 1px solid var(--sk-line);
    }
    .boot-skel-page {
        width: 100%;
        max-width: 860px;
        margin: 0 auto;
        padding: 20px 16px 32px;
        display: flex;
        flex-direction: column;
        gap: 24px;
        flex: 1;
        overflow: hidden;
    }
    .boot-skel-section {
        display: flex;
        flex-direction: column;
        gap: 12px;
    }
    .boot-skel-continue {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 12px;
        padding: 16px;
        border-radius: 8px;
        background: var(--sk-bg-2);
    }
    .boot-skel-continue-text {
        display: flex;
        flex-direction: column;
        gap: 7px;
        flex: 1;
        min-width: 0;
        flex-basis: calc(100% - 56px - 12px);
    }
    .boot-skel-cta {
        width: 100%;
        height: 44px;
    }

    .boot-skel-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 12px 16px;
    }
    .boot-skel-recent-row {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 48px;
    }
    .boot-skel-recent-text {
        display: flex;
        flex-direction: column;
        gap: 6px;
        flex: 1;
        min-width: 0;
    }

    .boot-skel-status {
        position: absolute;
        left: 0;
        right: 0;
        bottom: calc(64px + env(safe-area-inset-bottom, 0px));
        display: flex;
        justify-content: center;
        pointer-events: none;
    }
    .boot-skel-status span {
        font-size: 12px;
        color: var(--sk-muted);
        background: color-mix(in srgb, var(--sk-bg-0) 84%, transparent);
        border: 1px solid var(--sk-line);
        border-radius: 999px;
        padding: 4px 12px;
    }

    .boot-skel-tabbar {
        display: flex;
        flex-shrink: 0;
        height: calc(56px + env(safe-area-inset-bottom, 0px));
        padding-bottom: env(safe-area-inset-bottom, 0px);
        background: var(--sk-bg-0);
        border-top: 1px solid var(--sk-line);
        align-items: center;
        justify-content: space-around;
    }

    .sk-box {
        display: block;
        border-radius: 6px;
        background: var(--sk-fill);
        animation: boot-sk-pulse 1.5s ease-in-out infinite;
    }
    @keyframes boot-sk-pulse {
        0%, 100% { opacity: 0.45; }
        50% { opacity: 0.9; }
    }
    @media (prefers-reduced-motion: reduce) {
        .sk-box { animation: none; opacity: 0.65; }
    }

    @media (min-width: 720px) {
        .boot-skel-page { padding: 24px 24px 36px; gap: 28px; }
        .boot-skel-continue { flex-wrap: nowrap; gap: 16px; }
        .boot-skel-continue-text { flex-basis: auto; }
        .boot-skel-cta { width: 112px; height: 34px; flex-shrink: 0; }
        .boot-skel-grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
        .boot-skel-tabbar { display: none; }
        .boot-skel-status { bottom: 20px; }
    }

    @media (min-width: 1024px) {
        .boot-skel-nav { display: flex; }
        .boot-skel-top { display: none; }
    }
</style>
