<script lang="ts">
    import { additionalChatMenu, additionalHamburgerMenu, additionalSettingsMenu, type MenuDef } from 'src/ts/stores.svelte'
    import { isLite } from 'src/ts/lite'
    import PluginDefinedIcon from 'src/lib/Others/PluginDefinedIcon.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        onPick?: () => void
    }
    let { onPick = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())
    const buttons = $derived([...additionalChatMenu, ...additionalHamburgerMenu])
    const screens = $derived($isLite ? [] : additionalSettingsMenu)

    function run(m: MenuDef) {
        onPick()
        m.callback()
    }
</script>

{#snippet row(m: MenuDef, kind: string)}
    <button
        type="button"
        class="nu-row"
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
    {#if buttons.length > 0}
        <div class="nu-group-label">{t.pluginButtons}</div>
        {#each buttons as m, i (i + ':' + m.id)}
            {@render row(m, 'button')}
        {/each}
    {/if}
    {#if screens.length > 0}
        <div class="nu-group-label">{t.pluginScreens}</div>
        {#each screens as m, i (i + ':' + m.id)}
            {@render row(m, 'setting')}
        {/each}
    {/if}
    {#if buttons.length === 0 && screens.length === 0}
        <div class="nu-empty">{t.noPluginItems}</div>
    {/if}
</div>
