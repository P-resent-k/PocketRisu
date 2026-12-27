<script lang="ts">
    // Quick model switcher in the chat header: anchored popover on wide/narrow
    // viewports and a bottom sheet on phones (< 720px). Embeds ModelBind so
    // both model-preset bindings and legacy global models work identically.
    import { untrack } from 'svelte'
    import { FileBoxIcon, SettingsIcon, XIcon } from '@lucide/svelte'
    import { openSettings, SettingsRoute } from 'src/ts/routing'
    import ModelBind from 'src/lib/SideBars/ModelBind.svelte'
    import { syncLayer } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        anchor: { top: number; right: number } | null
        sheet: boolean
        onClose: () => void
    }
    let { anchor, sheet, onClose }: Props = $props()

    const t = $derived(getNewUiLabels())
    let panel = $state<HTMLElement | null>(null)

    $effect(() =>
        untrack(() => {
            const close = () => onClose()
            syncLayer('modelPopup', true, close)
            return () => syncLayer('modelPopup', false, close)
        })
    )

    $effect(() => {
        panel?.focus()
    })

    function onKey(e: KeyboardEvent) {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        onClose()
    }
</script>

<button
    type="button"
    class="nu-popup-scrim"
    class:nu-popup-scrim-dim={sheet}
    aria-label={t.closePanel}
    tabindex="-1"
    onclick={onClose}
></button>

<div
    class="nu-popup nu-chrome"
    class:nu-popup-sheet={sheet}
    role="dialog"
    aria-modal="true"
    aria-label={t.changeModel}
    tabindex="-1"
    bind:this={panel}
    onkeydown={onKey}
    data-nu-model-popup
    style={!sheet && anchor ? `top:${anchor.top}px;right:${anchor.right}px` : undefined}
>
    <div class="nu-popup-head">
        <strong>{t.changeModel}</strong>
        <span class="nu-spacer"></span>
        <button type="button" class="nu-btn nu-btn-icon" title={t.closePanel} aria-label={t.closePanel} onclick={onClose}>
            <XIcon size={18} />
        </button>
    </div>

    <div class="nu-popup-body">
        <div class="nu-classic-embed" style="padding-top:0">
            <ModelBind />
        </div>
    </div>

    <div class="nu-inspector-foot" style="display:flex;gap:var(--nu-s-2)">
        <button
            type="button"
            class="nu-btn nu-btn-sm"
            style="flex:1"
            onclick={() => {
                openSettings(SettingsRoute.ModelPreset)
                onClose()
            }}
        >
            <FileBoxIcon size={15} aria-hidden="true" />{t.modelPresetSettings}
        </button>
        <button
            type="button"
            class="nu-btn nu-btn-sm"
            style="flex:1"
            onclick={() => {
                openSettings(SettingsRoute.ChatBot)
                onClose()
            }}
        >
            <SettingsIcon size={15} aria-hidden="true" />{t.allChatBotSettings}
        </button>
    </div>
</div>
