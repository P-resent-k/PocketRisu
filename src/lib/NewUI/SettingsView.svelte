<script lang="ts">
    import { ArrowLeftIcon } from '@lucide/svelte'
    import { settingsOpen, SettingsMenuIndex } from 'src/ts/stores.svelte'
    import Settings from 'src/lib/Setting/Settings.svelte'
    import { nuState } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    const t = $derived(getNewUiLabels())

    // Below 700px Classic Settings shows either the category list or one page.
    // If settings was entered from the menu, step back to the menu first;
    // if entered via a direct shortcut (Persona/Modules/Plugins), close directly.
    function back() {
        if (window.innerWidth < 700 && !nuState.settingsDirectEntry && $SettingsMenuIndex !== -1) {
            SettingsMenuIndex.set(-1)
            return
        }
        settingsOpen.set(false)
        SettingsMenuIndex.set(-1)
    }
</script>

<div class="nu-main">
    <header class="nu-topbar nu-chrome">
        <button type="button" class="nu-btn nu-btn-icon" title={t.back} aria-label={t.back} onclick={back}>
            <ArrowLeftIcon size={18} aria-hidden="true" />
        </button>
        <div class="nu-topbar-title"><strong>{t.settings}</strong></div>
        <span class="nu-spacer"></span>
    </header>
    <div class="nu-embed">
        <Settings />
    </div>
</div>
