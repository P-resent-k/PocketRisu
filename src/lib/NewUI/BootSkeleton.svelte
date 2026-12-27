<script lang="ts">
    // App-shell boot skeleton: renders real, predictable static chrome
    // (brand, topbar, navigator controls, headings, bottom tab bar) while
    // pulsing skeleton placeholders only for dynamic database content.
    import './newui.css'
    import {
        ChevronRightIcon,
        CodeIcon,
        ContactIcon,
        FolderCogIcon,
        HomeIcon,
        PackageIcon,
        PanelLeftCloseIcon,
        PanelLeftIcon,
        PanelLeftOpenIcon,
        PlusIcon,
        SearchIcon,
        SettingsIcon,
        UsersIcon,
    } from '@lucide/svelte'
    import { LoadingStatusState } from 'src/ts/stores.svelte'
    import { nuState, readPref } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    const t = $derived(getNewUiLabels())
    let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280)
    const layout = $derived<'wide' | 'narrow' | 'phone'>(
        viewportWidth < 720 ? 'phone' : viewportWidth < 1024 ? 'narrow' : 'wide'
    )
    const savedOrder = readPref('charOrder', 'mine') === 'recent' ? 'recent' : 'mine'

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

<svelte:window bind:innerWidth={viewportWidth} />

<div class="nu-root" data-layout={layout} role="status" aria-busy="true" aria-label={LoadingStatusState.text || 'Loading PocketRisu'}>
    <div class="nu-shell">
        {#if layout === 'wide' && nuState.navCollapsed}
            <nav class="nu-nav nu-nav-rail nu-chrome" aria-hidden="true">
                <div class="nu-rail">
                    <span class="nu-rail-btn nu-inert"><PanelLeftOpenIcon size={18} /></span>
                    <div class="nu-rail-group">
                        <span class="nu-rail-btn nu-inert" aria-current="true"><HomeIcon size={18} /></span>
                        <span class="nu-rail-btn nu-inert"><ContactIcon size={18} /></span>
                        <span class="nu-rail-btn nu-inert"><PackageIcon size={18} /></span>
                        <span class="nu-rail-btn nu-inert"><CodeIcon size={18} /></span>
                    </div>
                    <div class="nu-rail-sep"></div>
                    <span class="nu-rail-btn nu-inert"><PlusIcon size={18} /></span>
                    <div class="nu-rail-list">
                        {#each navRows.slice(0, 5) as _, i (i)}
                            <span class="nu-rail-btn nu-inert"><span class="boot-sk-box" style="width:28px;height:28px"></span></span>
                        {/each}
                    </div>
                    <div class="nu-rail-foot">
                        <span class="nu-rail-btn nu-inert"><SettingsIcon size={18} /></span>
                    </div>
                </div>
            </nav>
        {:else if layout === 'wide'}
            <nav class="nu-nav nu-chrome" aria-hidden="true">
                <div class="nu-nav-head">
                    <span class="nu-brand">
                        <img class="nu-logo" src="/logo_32.png" alt="" />
                        PocketRisu
                    </span>
                    <span class="nu-spacer"></span>
                    <span class="nu-btn nu-btn-icon nu-inert"><PanelLeftCloseIcon size={18} /></span>
                </div>

                <div class="nu-list" style="padding-bottom:var(--nu-s-2)">
                    <div class="nu-row nu-inert" aria-current="true">
                        <HomeIcon size={16} />
                        <span class="nu-row-title">{t.home}</span>
                    </div>
                    <div class="nu-row nu-inert">
                        <ChevronRightIcon size={16} />
                        <span class="nu-row-title">{t.shortcuts}</span>
                        <span class="nu-row-trail">3</span>
                    </div>
                </div>

                <div style="display:flex;flex-direction:column;min-height:0;flex:1">
                    <div style="display:flex;flex-direction:column;gap:var(--nu-s-2);padding:0 var(--nu-s-3) var(--nu-s-2)">
                        <div class="nu-field nu-inert">
                            <SearchIcon size={16} />
                            <span style="color:var(--nu-text-3)">{t.searchCharacters}</span>
                        </div>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--nu-s-2)">
                            <div class="nu-seg nu-inert">
                                <button type="button" tabindex="-1" aria-pressed={savedOrder === 'mine'}>{t.orderMine}</button>
                                <button type="button" tabindex="-1" aria-pressed={savedOrder === 'recent'}>{t.orderRecent}</button>
                            </div>
                            <div style="display:flex;align-items:center;gap:4px">
                                <span class="nu-btn nu-btn-icon nu-btn-sm nu-inert"><FolderCogIcon size={16} /></span>
                                <span class="nu-btn nu-btn-icon nu-btn-sm nu-inert"><PlusIcon size={16} /></span>
                            </div>
                        </div>
                    </div>

                    <div class="nu-list" style="overflow:hidden;flex:1">
                        {#each navRows as widthPct, i (i)}
                            <div class="nu-row nu-inert">
                                <span class="boot-sk-box" style="width:28px;height:28px;flex-shrink:0"></span>
                                <span class="boot-sk-box" style={`width:${widthPct}%;height:14px`}></span>
                            </div>
                        {/each}
                    </div>
                </div>

                <div class="nu-nav-foot">
                    <span class="nu-spacer"></span>
                    <span class="nu-btn nu-btn-icon nu-inert"><SettingsIcon size={18} /></span>
                </div>
            </nav>
        {/if}

        <div class="nu-main">
            {#if layout !== 'wide'}
                <header class="nu-topbar nu-chrome" aria-hidden="true">
                    {#if layout !== 'phone'}
                        <span class="nu-btn nu-btn-icon nu-inert"><PanelLeftIcon size={18} /></span>
                    {/if}
                    <div class="nu-topbar-title" style="padding-left:var(--nu-s-2)">
                        <strong>PocketRisu</strong>
                    </div>
                    <span class="nu-spacer"></span>
                </header>
            {/if}

            <div class="nu-scroll nu-chrome" style="flex:1" aria-hidden="true">
                <div class="nu-page">
                    <section class="nu-section">
                        <h1 class="nu-h1">{t.continueTitle}</h1>
                        <div class="nu-continue">
                            <span class="boot-sk-box" style="width:56px;height:56px;border-radius:var(--nu-r-md);flex-shrink:0"></span>
                            <div class="nu-continue-text" style="gap:7px">
                                <span class="boot-sk-box" style="width:46%;height:18px"></span>
                                <span class="boot-sk-box" style="width:32%;height:13px"></span>
                                <span class="boot-sk-box" style="width:88%;height:14px;margin-top:2px"></span>
                                <span class="boot-sk-box" style="width:66%;height:14px"></span>
                            </div>
                            <span class="nu-btn nu-btn-primary nu-inert boot-sk-cta">{t.continueChat}</span>
                        </div>
                    </section>

                    <section class="nu-section">
                        <h2 class="nu-h2">{t.recent}</h2>
                        <div class="nu-recent-grid">
                            {#each recentRows as row, i (i)}
                                <div class="nu-row nu-row-rich nu-inert">
                                    <span class="boot-sk-box" style="width:40px;height:40px;flex-shrink:0"></span>
                                    <span class="nu-row-main" style="gap:6px">
                                        <span class="boot-sk-box" style={`width:${row.title};height:15px`}></span>
                                        <span class="boot-sk-box" style={`width:${row.meta};height:12px`}></span>
                                    </span>
                                </div>
                            {/each}
                        </div>
                    </section>
                </div>
            </div>

            {#if LoadingStatusState.text}
                <div class="boot-sk-status" class:boot-sk-status-phone={layout === 'phone'}>
                    <span>{LoadingStatusState.text}</span>
                </div>
            {/if}

            {#if layout === 'phone'}
                <nav class="nu-tabbar nu-chrome" aria-hidden="true">
                    <button type="button" tabindex="-1" class="nu-inert" aria-current="page">
                        <HomeIcon size={20} />{t.home}
                    </button>
                    <button type="button" tabindex="-1" class="nu-inert">
                        <UsersIcon size={20} />{t.characters}
                    </button>
                    <button type="button" tabindex="-1" class="nu-inert">
                        <SettingsIcon size={20} />{t.settings}
                    </button>
                </nav>
            {/if}
        </div>
    </div>
</div>

<style>
    .nu-inert {
        pointer-events: none;
        user-select: none;
    }

    .boot-sk-cta {
        opacity: 0.45;
    }

    .boot-sk-box {
        display: block;
        border-radius: 6px;
        background: color-mix(in srgb, var(--nu-text-1, #f4f4f5) 10%, transparent);
        animation: boot-sk-pulse 1.5s ease-in-out infinite;
    }

    .boot-sk-status {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 20px;
        display: flex;
        justify-content: center;
        pointer-events: none;
    }
    .boot-sk-status-phone {
        bottom: calc(64px + env(safe-area-inset-bottom, 0px));
    }
    .boot-sk-status span {
        font-size: 12px;
        color: var(--nu-text-2);
        background: color-mix(in srgb, var(--nu-bg-0) 86%, transparent);
        border: 1px solid var(--nu-line);
        border-radius: 999px;
        padding: 4px 12px;
    }

    @keyframes boot-sk-pulse {
        0%, 100% { opacity: 0.45; }
        50% { opacity: 0.9; }
    }

    @media (prefers-reduced-motion: reduce) {
        .boot-sk-box { animation: none; opacity: 0.65; }
    }
</style>
