<script lang="ts">
    import { uiMode, setUiModePreference, type UiModePreference } from './uiMode.svelte'
    import { getNewUiLabels } from './i18n'

    const t = $derived(getNewUiLabels())

    const options = $derived<{ value: UiModePreference; label: string }[]>([
        { value: 'auto', label: t.uiModeAuto },
        { value: 'new', label: t.uiModeNew },
        { value: 'classic', label: t.uiModeClassic },
    ])
</script>

<div class="rounded-md border border-darkborderc bg-darkbg/60 p-3 mb-4 flex flex-col gap-2">
    <div class="flex flex-col gap-0.5">
        <span class="text-sm font-semibold text-textcolor">{t.uiModeTitle}</span>
        <span class="text-xs text-textcolor2">{t.uiModeDesc}</span>
    </div>
    <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.uiModeTitle}>
        {#each options as opt (opt.value)}
            {@const active = uiMode.preference === opt.value}
            <button
                type="button"
                role="radio"
                aria-checked={active}
                class="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer {active
                    ? 'border-primary bg-primary/15 text-textcolor'
                    : 'border-darkborderc bg-darkbg text-textcolor2 hover:border-borderc hover:text-textcolor'}"
                onclick={() => setUiModePreference(opt.value)}
            >
                {opt.label}
            </button>
        {/each}
    </div>
</div>
