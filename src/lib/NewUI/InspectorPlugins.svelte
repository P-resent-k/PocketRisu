<script lang="ts">
    import { ChevronDownIcon, ChevronRightIcon } from '@lucide/svelte'
    import { additionalChatMenu, additionalHamburgerMenu, additionalSettingsMenu, type MenuDef } from 'src/ts/stores.svelte'
    import { isLite } from 'src/ts/lite'
    import PluginDefinedIcon from 'src/lib/Others/PluginDefinedIcon.svelte'
    import { getNewUiLabels } from './i18n'
    import { groupPluginMenus } from './pluginMenus'

    interface Props {
        onPick?: () => void
    }
    let { onPick = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())
    const grouped = $derived(
        groupPluginMenus(additionalChatMenu, additionalHamburgerMenu, $isLite ? [] : additionalSettingsMenu)
    )
    let settingsExpanded = $state(false)

    function run(m: MenuDef) {
        onPick()
        m.callback()
    }
</script>

{#snippet row(m: MenuDef, kind: string, indent = false)}
    <button
        type="button"
        class="nu-row"
        class:nu-indent={indent}
        title={m.name}
        data-plugin-button-id={m.id}
        data-plugin-item={kind}
        onclick={() => run(m)}
    >
        <PluginDefinedIcon ico={m} className="nu-plugin-icon" />
        <span class="nu-row-title">{m.name}</span>
    </button>
{/snippet}

<div class="nu-list" data-nu-plugin-buttons>
    {#if grouped.primary.length > 0}
        <div class="nu-group-label">{t.pluginButtons}</div>
        {#each grouped.primary as entry, i (i + ':' + entry.item.id)}
            {@render row(entry.item, entry.kind)}
        {/each}
    {/if}

    {#if grouped.overlappingSettings.length > 0}
        <div style="margin-top:var(--nu-s-2)">
            <button
                type="button"
                class="nu-row nu-row-dim"
                aria-expanded={settingsExpanded}
                onclick={() => (settingsExpanded = !settingsExpanded)}
            >
                {#if settingsExpanded}
                    <ChevronDownIcon size={16} aria-hidden="true" />
                {:else}
                    <ChevronRightIcon size={16} aria-hidden="true" />
                {/if}
                <span class="nu-row-title">{t.pluginScreens}</span>
                <span class="nu-row-trail">{grouped.overlappingSettings.length}</span>
            </button>
            {#if settingsExpanded}
                {#each grouped.overlappingSettings as m, i (i + ':' + m.id)}
                    {@render row(m, 'setting', true)}
                {/each}
            {/if}
        </div>
    {/if}

    {#if grouped.primary.length === 0 && grouped.overlappingSettings.length === 0}
        <div class="nu-empty">{t.noPluginItems}</div>
    {/if}
</div>
