<script lang="ts">
    import { CodeIcon, ContactIcon, HomeIcon, PackageIcon, SettingsIcon } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { selectedCharID, settingsOpen, SettingsMenuIndex } from 'src/ts/stores.svelte'
    import { deselectCharacter } from 'src/ts/characters'
    import { openSettings, SettingsRoute } from 'src/ts/routing'
    import CharacterList from './CharacterList.svelte'
    import PluginButtons from './PluginButtons.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        drawer?: boolean
        onPick?: () => void
    }
    let { drawer = false, onPick = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())

    const shortcuts = [
        { route: SettingsRoute.Persona, icon: ContactIcon, label: () => language.persona },
        { route: SettingsRoute.Module, icon: PackageIcon, label: () => language.modules },
        { route: SettingsRoute.Plugin, icon: CodeIcon, label: () => language.plugin },
    ]
</script>

<nav class="nu-nav nu-chrome" class:nu-nav-drawer={drawer} aria-label={t.characters}>
    <div class="nu-nav-head">
        <span class="nu-brand">
            <img class="nu-logo" src="/logo_32.png" alt="" aria-hidden="true" />
            PocketRisu
        </span>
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
        {#each shortcuts as item (item.route)}
            {@const Icon = item.icon}
            <button
                type="button"
                class="nu-row"
                aria-current={$settingsOpen && $SettingsMenuIndex === item.route ? 'true' : undefined}
                onclick={() => {
                    openSettings(item.route)
                    onPick()
                }}
            >
                <Icon size={16} aria-hidden="true" />
                <span class="nu-row-title">{item.label()}</span>
            </button>
        {/each}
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
                settingsOpen.set(true)
                onPick()
            }}
        >
            <SettingsIcon size={18} />
        </button>
    </div>
</nav>
