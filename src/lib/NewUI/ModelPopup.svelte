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
        anchor: { top: number; left: number } | null
        sheet: boolean
        onClose: () => void
    }
    let { anchor, sheet, onClose }: Props = $props()

    const t = $derived(getNewUiLabels())
    let panel = $state<HTMLElement | null>(null)
    let vw = $state(typeof window !== 'undefined' ? window.innerWidth : 1280)
    let vh = $state(typeof window !== 'undefined' ? window.innerHeight : 800)

    const clampedStyle = $derived.by(() => {
        if (sheet || !anchor) return undefined
        const margin = 8
        const popupWidth = Math.min(420, Math.max(240, vw - margin * 2))
        const left = Math.max(margin, Math.min(anchor.left, Math.round(vw - popupWidth - margin)))
        const top = Math.max(margin, Math.min(anchor.top, Math.max(margin, vh - 180)))
        const maxHeight = Math.max(160, Math.min(640, vh - top - margin))
        return `top:${top}px;left:${left}px;max-height:${maxHeight}px`
    })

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

<svelte:window bind:innerWidth={vw} bind:innerHeight={vh} />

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
    style={clampedStyle}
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
