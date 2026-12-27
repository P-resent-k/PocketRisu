<script lang="ts">
    // Plugin buttons registered with location 'hamburger'.
    // Navigator shows them as a collapsible section; phone top bar shows a compact menu.
    import { ChevronDownIcon, ChevronRightIcon, PuzzleIcon } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { additionalHamburgerMenu, type MenuDef } from 'src/ts/stores.svelte'
    import PluginDefinedIcon from 'src/lib/Others/PluginDefinedIcon.svelte'
    import { readPref, writePref } from './nav.svelte'

    interface Props {
        variant?: 'section' | 'menu'
        onPick?: () => void
    }
    let { variant = 'section', onPick = () => {} }: Props = $props()

    let open = $state(readPref('pluginButtons', 'closed') === 'open')
    let menuOpen = $state(false)
    let wrapEl = $state<HTMLElement | null>(null)
    let menuStyle = $state('')

    function toggleMenu(e: MouseEvent) {
        if (!menuOpen) {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
            const width = Math.min(280, window.innerWidth - 16)
            if (r.left < window.innerWidth / 2) {
                // Anchor beside the left icon rail when triggered from the left side.
                const left = Math.min(r.right + 8, Math.max(8, window.innerWidth - width - 8))
                const top = Math.min(r.top, Math.max(8, window.innerHeight - 240))
                menuStyle = `top:${Math.round(top)}px;left:${Math.round(left)}px`
            } else {
                const right = Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - width - 8))
                menuStyle = `top:${Math.round(r.bottom + 4)}px;right:${Math.round(right)}px`
            }
        }
        menuOpen = !menuOpen
    }

    function toggleSection() {
        open = !open
        writePref('pluginButtons', open ? 'open' : 'closed')
    }

    function press(m: MenuDef) {
        menuOpen = false
        onPick()
        m.callback()
    }

    function onWindowPointer(e: PointerEvent) {
        if (menuOpen && wrapEl && !wrapEl.contains(e.target as Node)) menuOpen = false
    }

    function onWindowKey(e: KeyboardEvent) {
        if (menuOpen && e.key === 'Escape') {
            menuOpen = false
            e.stopPropagation()
        }
    }
</script>

<svelte:window onpointerdown={onWindowPointer} onkeydown={onWindowKey} />

{#snippet item(m: MenuDef, menu: boolean)}
    <button
        type="button"
        class="nu-row"
        class:nu-indent={!menu}
        role={menu ? 'menuitem' : undefined}
        title={m.name}
        data-plugin-button-id={m.id}
        onclick={() => press(m)}
    >
        <PluginDefinedIcon ico={m} className="nu-plugin-icon" />
        <span class="nu-row-title">{m.name}</span>
    </button>
{/snippet}

{#if additionalHamburgerMenu.length > 0}
    {#if variant === 'section'}
        <div class="nu-plugin-section" data-nu-plugin-buttons>
            <button type="button" class="nu-row" aria-expanded={open} onclick={toggleSection}>
                {#if open}<ChevronDownIcon size={16} aria-hidden="true" />{:else}<ChevronRightIcon size={16} aria-hidden="true" />{/if}
                <span class="nu-row-title">{language.plugin}</span>
                <span class="nu-row-trail">{additionalHamburgerMenu.length}</span>
            </button>
            {#if open}
                <div class="nu-plugin-list nu-scroll">
                    {#each additionalHamburgerMenu as m, i (i + ':' + m.id)}
                        {@render item(m, false)}
                    {/each}
                </div>
            {/if}
        </div>
    {:else}
        <div class="nu-plugin-menu-wrap" bind:this={wrapEl} data-nu-plugin-buttons>
            <button
                type="button"
                class="nu-btn nu-btn-icon"
                title={language.plugin}
                aria-label={language.plugin}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onclick={toggleMenu}
            >
                <PuzzleIcon size={18} />
            </button>
            {#if menuOpen}
                <div class="nu-plugin-menu nu-scroll" role="menu" aria-label={language.plugin} style={menuStyle}>
                    {#each additionalHamburgerMenu as m, i (i + ':' + m.id)}
                        {@render item(m, true)}
                    {/each}
                </div>
            {/if}
        </div>
    {/if}
{/if}
