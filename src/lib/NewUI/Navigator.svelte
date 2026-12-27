<script lang="ts">
    import { HomeIcon, PanelLeftCloseIcon, SettingsIcon } from '@lucide/svelte'
    import { selectedCharID, settingsOpen, SettingsMenuIndex } from 'src/ts/stores.svelte'
    import { deselectCharacter } from 'src/ts/characters'
    import CharacterList from './CharacterList.svelte'
    import PluginButtons from './PluginButtons.svelte'
    import SettingsShortcuts from './SettingsShortcuts.svelte'
    import SidebarRail from './SidebarRail.svelte'
    import { nuState, setNavCollapsed } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        drawer?: boolean
        onPick?: () => void
    }
    let { drawer = false, onPick = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())
    const rail = $derived(!drawer && nuState.navCollapsed)
</script>

<nav class="nu-nav nu-chrome" class:nu-nav-drawer={drawer} class:nu-nav-rail={rail} aria-label={t.characters}>
    {#if rail}
        <SidebarRail />
    {:else}
    <div class="nu-nav-head">
        <span class="nu-brand">
            <img class="nu-logo" src="/logo_32.png" alt="" aria-hidden="true" />
            PocketRisu
        </span>
        {#if !drawer}
            <span class="nu-spacer"></span>
            <button
                type="button"
                class="nu-btn nu-btn-icon"
                title={t.toggleSidebar}
                aria-label={t.toggleSidebar}
                data-nu-nav-toggle
                onclick={() => setNavCollapsed(true)}
            >
                <PanelLeftCloseIcon size={18} />
            </button>
        {/if}
    </div>
    <div class="nu-list" style="padding-bottom:var(--nu-s-2)">
        <button
            type="button"
            class="nu-row"
            aria-current={$selectedCharID < 0 && !$settingsOpen ? 'true' : undefined}
            onclick={() => {
                deselectCharacter()
                settingsOpen.set(false)
                onPick()
            }}
        >
            <HomeIcon size={16} aria-hidden="true" />
            <span class="nu-row-title">{t.home}</span>
        </button>
        <SettingsShortcuts {onPick} />
        <PluginButtons {onPick} />
    </div>
    <CharacterList {onPick} />
    <div class="nu-nav-foot">
        <span class="nu-spacer"></span>
        <button
            type="button"
            class="nu-btn nu-btn-icon"
            title={t.settings}
            aria-label={t.settings}
            aria-pressed={$settingsOpen}
            onclick={() => {
                SettingsMenuIndex.set(-1)
                settingsOpen.set(true)
                onPick()
            }}
        >
            <SettingsIcon size={18} />
        </button>
    </div>
    {/if}
</nav>
