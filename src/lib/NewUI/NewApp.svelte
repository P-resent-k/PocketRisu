<script lang="ts">
    import './newui.css'
    import { onDestroy, onMount } from 'svelte'
    import { CodeIcon, ContactIcon, HomeIcon, PackageIcon, PanelLeftIcon, SettingsIcon, UsersIcon } from '@lucide/svelte'
    import { get } from 'svelte/store'
    import { language } from 'src/lang'
    import {
        alertStore,
        bookmarkListOpen,
        chatEditorOverlay,
        hypaV3ModalOpen,
        openCharacterManager,
        openMemoryPresetList,
        openModelPresetList,
        openModelProfileBrowser,
        openPersonaList,
        openPresetList,
        openThemePresetList,
        popUpEditorStore,
        selectedCharID,
        SettingsMenuIndex,
        settingsOpen,
    } from 'src/ts/stores.svelte'
    import { assetViewerStore } from 'src/ts/assetViewer.svelte'
    import { deselectCharacter } from 'src/ts/characters'
    import { openSettings, SettingsRoute } from 'src/ts/routing'
    import CharacterManager from 'src/lib/CharacterManager/CharacterManager.svelte'
    import Navigator from './Navigator.svelte'
    import Home from './Home.svelte'
    import ChatView from './ChatView.svelte'
    import SettingsView from './SettingsView.svelte'
    import CharacterList from './CharacterList.svelte'
    import PluginButtons from './PluginButtons.svelte'
    import { closeTopLayerFromShell, nuState, startBackHandling, stopBackHandling, syncLayer } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    const t = $derived(getNewUiLabels())

    let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280)
    const layout = $derived<'wide' | 'narrow' | 'phone'>(
        viewportWidth < 720 ? 'phone' : viewportWidth < 1024 ? 'narrow' : 'wide'
    )
    const dockInspector = $derived(viewportWidth >= 1280)

    const phoneShortcuts = [
        { route: SettingsRoute.Persona, icon: ContactIcon, label: () => language.persona },
        { route: SettingsRoute.Module, icon: PackageIcon, label: () => language.modules },
        { route: SettingsRoute.Plugin, icon: CodeIcon, label: () => language.plugin },
    ]

    function hasHigherGlobalOverlay(): boolean {
        if (
            get(openPresetList) ||
            get(openModelPresetList) ||
            get(openModelProfileBrowser) ||
            get(openThemePresetList) ||
            get(openPersonaList) ||
            get(openMemoryPresetList) ||
            get(openCharacterManager) ||
            get(bookmarkListOpen) ||
            get(hypaV3ModalOpen) ||
            get(alertStore).type !== 'none' ||
            popUpEditorStore.open ||
            assetViewerStore.open ||
            chatEditorOverlay.count > 0
        ) {
            return true
        }
        if (typeof document !== 'undefined') {
            const extraDialog = document.querySelector('[role="dialog"]:not([data-nu-model-popup]), [role="alertdialog"]')
            if (extraDialog && (extraDialog as HTMLElement).getClientRects?.().length > 0) {
                return true
            }
        }
        return false
    }

    function handleNativeBack(): boolean {
        // Let bridge.js close PocketRisu global modals/pickers on top of the shell first.
        if (hasHigherGlobalOverlay()) return false

        // Below 700px, step back from a settings subpage to the settings menu first.
        if (get(settingsOpen) && window.innerWidth < 700 && get(SettingsMenuIndex) !== -1) {
            SettingsMenuIndex.set(-1)
            return true
        }

        return closeTopLayerFromShell()
    }

    onMount(() => {
        startBackHandling()
        const w = window as unknown as { __risupostBack?: () => boolean }
        w.__risupostBack = handleNativeBack
        return () => {
            if (w.__risupostBack === handleNativeBack) {
                delete w.__risupostBack
            }
            stopBackHandling()
        }
    })

    onDestroy(() => {
        stopBackHandling()
    })

    $effect(() => {
        syncLayer('chat', $selectedCharID >= 0, () => deselectCharacter())
    })
    $effect(() => {
        syncLayer('settings', $settingsOpen, () => {
            settingsOpen.set(false)
            SettingsMenuIndex.set(-1)
        })
    })
    $effect(() => {
        syncLayer('nav', layout !== 'wide' && nuState.navOpen, () => {
            nuState.navOpen = false
        })
    })
    $effect(() => {
        syncLayer('mobileChars', layout === 'phone' && nuState.mobileTab === 'characters', () => {
            nuState.mobileTab = 'home'
        })
    })
    $effect(() => {
        if (layout === 'wide') nuState.navOpen = false
    })
    $effect(() => {
        if ($selectedCharID < 0) nuState.charEdit = false
    })

    function onKeydown(e: KeyboardEvent) {
        if (e.key === 'Escape' && nuState.navOpen) {
            nuState.navOpen = false
        }
    }
</script>

<svelte:window bind:innerWidth={viewportWidth} onkeydowncapture={onKeydown} />

<div class="nu-root" data-layout={layout}>
    <div class="nu-shell">
        {#if layout === 'wide'}
            <Navigator />
        {:else if layout === 'narrow' && nuState.navOpen}
            <button type="button" class="nu-scrim" aria-label={t.closePanel} onclick={() => (nuState.navOpen = false)}></button>
            <Navigator drawer onPick={() => (nuState.navOpen = false)} />
        {/if}

        {#if $settingsOpen}
            <SettingsView />
        {:else if $selectedCharID >= 0}
            <ChatView {layout} {dockInspector} />
        {:else}
            <div class="nu-main">
                {#if layout !== 'wide'}
                    <header class="nu-topbar nu-chrome">
                        {#if layout === 'narrow'}
                            <button
                                type="button"
                                class="nu-btn nu-btn-icon"
                                title={t.characters}
                                aria-label={t.characters}
                                aria-expanded={nuState.navOpen}
                                onclick={() => (nuState.navOpen = !nuState.navOpen)}
                            >
                                <PanelLeftIcon size={18} />
                            </button>
                        {/if}
                        <div class="nu-topbar-title" style="padding-left:var(--nu-s-2)">
                            <strong>{layout === 'phone' && nuState.mobileTab === 'characters' ? t.characters : 'PocketRisu'}</strong>
                        </div>
                        <span class="nu-spacer"></span>
                        {#if layout === 'phone'}
                            <PluginButtons variant="menu" />
                        {/if}
                    </header>
                {/if}

                {#if layout === 'phone' && nuState.mobileTab === 'characters'}
                    <div class="nu-chrome" style="display:flex;flex-direction:column;flex:1;min-height:0;padding-top:var(--nu-s-3);background:var(--nu-bg-0)">
                        <div class="nu-list" style="flex:none;padding-bottom:var(--nu-s-2)">
                            {#each phoneShortcuts as item (item.route)}
                                {@const Icon = item.icon}
                                <button type="button" class="nu-row" onclick={() => openSettings(item.route)}>
                                    <Icon size={16} aria-hidden="true" />
                                    <span class="nu-row-title">{item.label()}</span>
                                </button>
                            {/each}
                        </div>
                        <CharacterList />
                    </div>
                {:else}
                    <Home compact={layout === 'phone'} />
                {/if}

                {#if layout === 'phone'}
                    <nav class="nu-tabbar nu-chrome" aria-label={t.mainNavigation}>
                        <button
                            type="button"
                            aria-current={nuState.mobileTab === 'home' ? 'page' : undefined}
                            onclick={() => (nuState.mobileTab = 'home')}
                        >
                            <HomeIcon size={20} aria-hidden="true" />{t.home}
                        </button>
                        <button
                            type="button"
                            aria-current={nuState.mobileTab === 'characters' ? 'page' : undefined}
                            onclick={() => (nuState.mobileTab = 'characters')}
                        >
                            <UsersIcon size={20} aria-hidden="true" />{t.characters}
                        </button>
                        <button type="button" onclick={() => settingsOpen.set(true)}>
                            <SettingsIcon size={20} aria-hidden="true" />{t.settings}
                        </button>
                    </nav>
                {/if}
            </div>
        {/if}
    </div>

    {#if $openCharacterManager}
        <CharacterManager />
    {/if}
</div>
