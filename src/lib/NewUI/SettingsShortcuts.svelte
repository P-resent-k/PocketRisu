<script lang="ts">
    // Collapsible quick settings shortcuts (Persona / Modules / Plugins).
    // Collapsed by default so the character list stays prominent on folded phones.
    import { ChevronDownIcon, ChevronRightIcon, CodeIcon, ContactIcon, PackageIcon } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { SettingsMenuIndex, settingsOpen } from 'src/ts/stores.svelte'
    import { openSettings, SettingsRoute } from 'src/ts/routing'
    import { readPref, writePref } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        onPick?: () => void
    }
    let { onPick = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())

    let open = $state(readPref('shortcutsOpen', 'closed') === 'open')

    const items = [
        { route: SettingsRoute.Persona, icon: ContactIcon, label: () => language.persona },
        { route: SettingsRoute.Module, icon: PackageIcon, label: () => language.modules },
        { route: SettingsRoute.Plugin, icon: CodeIcon, label: () => language.plugin },
    ]

    function toggle() {
        open = !open
        writePref('shortcutsOpen', open ? 'open' : 'closed')
    }
</script>

<div class="nu-shortcuts-section" data-nu-settings-shortcuts>
    <button type="button" class="nu-row" aria-expanded={open} onclick={toggle}>
        {#if open}
            <ChevronDownIcon size={16} aria-hidden="true" />
        {:else}
            <ChevronRightIcon size={16} aria-hidden="true" />
        {/if}
        <span class="nu-row-title">{t.shortcuts}</span>
        <span class="nu-row-trail">{items.length}</span>
    </button>
    {#if open}
        {#each items as item (item.route)}
            {@const Icon = item.icon}
            <button
                type="button"
                class="nu-row nu-indent"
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
    {/if}
</div>
