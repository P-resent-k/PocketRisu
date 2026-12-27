<script lang="ts">
    // Wide-mode navigator folded to a 56px icon rail (benchmarked after RisuPost).
    import {
        CodeIcon,
        ContactIcon,
        FolderIcon,
        FolderOpenIcon,
        HomeIcon,
        PackageIcon,
        PanelLeftOpenIcon,
        PlusIcon,
        SettingsIcon,
    } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { DBState, selectedCharID, SettingsMenuIndex, settingsOpen } from 'src/ts/stores.svelte'
    import { addCharacter, changeChar, deselectCharacter } from 'src/ts/characters'
    import { promptActivateCharacter } from 'src/ts/characterArchive'
    import { openSettings, SettingsRoute } from 'src/ts/routing'
    import Avatar from './Avatar.svelte'
    import PluginButtons from './PluginButtons.svelte'
    import { buildCharacterTree, type ArchivedEntry, type CharEntry } from './data.svelte'
    import { readPref, setNavCollapsed, writePref } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    const t = $derived(getNewUiLabels())

    const shortcuts = [
        { route: SettingsRoute.Persona, icon: ContactIcon, label: () => language.persona },
        { route: SettingsRoute.Module, icon: PackageIcon, label: () => language.modules },
        { route: SettingsRoute.Plugin, icon: CodeIcon, label: () => language.plugin },
    ]

    // Share folder collapse state with CharacterList.
    let collapsed = $state<string[]>(safeParse(readPref('collapsedFolders', '[]')))
    function safeParse(s: string): string[] {
        try {
            const v = JSON.parse(s)
            return Array.isArray(v) ? v : []
        } catch {
            return []
        }
    }
    function toggleFolder(id: string) {
        collapsed = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
        writePref('collapsedFolders', JSON.stringify(collapsed))
    }

    const tree = $derived.by(() => {
        void DBState.db.characterOrder
        void DBState.db.characters?.length
        void DBState.db.nodeOnlyHiddenCharacterIds
        return buildCharacterTree()
    })

    function pick(e: CharEntry | ArchivedEntry) {
        settingsOpen.set(false)
        if (e.type === 'char') changeChar(e.index)
        else void promptActivateCharacter(e.chaId, {})
    }

    function onKeydown(e: KeyboardEvent) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        const root = e.currentTarget as HTMLElement
        const items = [...root.querySelectorAll<HTMLElement>('button:not([disabled])')].filter(
            (b) => b.offsetParent !== null
        )
        const i = items.indexOf(document.activeElement as HTMLElement)
        if (i < 0) return
        e.preventDefault()
        items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
    }
</script>

{#snippet charButton(e: CharEntry | ArchivedEntry)}
    {@const label = e.type === 'archived' ? `${e.name || '—'} (${t.archived})` : (e.name || '—')}
    <button
        type="button"
        class="nu-rail-btn nu-rail-char"
        class:nu-row-dim={e.type === 'archived'}
        title={label}
        aria-label={label}
        data-cha-id={e.chaId}
        aria-current={e.type === 'char' && $selectedCharID === e.index ? 'true' : undefined}
        onclick={() => pick(e)}
    >
        <Avatar image={e.image} name={e.name} />
    </button>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="nu-rail" data-nu-rail onkeydown={onKeydown}>
    <button
        type="button"
        class="nu-rail-btn"
        data-nu-nav-toggle
        title={t.toggleSidebar}
        aria-label={t.toggleSidebar}
        onclick={() => setNavCollapsed(false)}
    >
        <PanelLeftOpenIcon size={18} />
    </button>

    <div class="nu-rail-group">
        <button
            type="button"
            class="nu-rail-btn"
            title={t.home}
            aria-label={t.home}
            aria-current={$selectedCharID < 0 && !$settingsOpen ? 'true' : undefined}
            onclick={() => {
                deselectCharacter()
                settingsOpen.set(false)
            }}
        >
            <HomeIcon size={18} />
        </button>

        {#each shortcuts as item (item.route)}
            {@const Icon = item.icon}
            <button
                type="button"
                class="nu-rail-btn"
                title={item.label()}
                aria-label={item.label()}
                aria-current={$settingsOpen && $SettingsMenuIndex === item.route ? 'true' : undefined}
                onclick={() => openSettings(item.route)}
            >
                <Icon size={18} />
            </button>
        {/each}

        <PluginButtons variant="menu" />
    </div>

    <div class="nu-rail-sep" role="separator"></div>

    <button
        type="button"
        class="nu-rail-btn"
        title={t.addCharacter}
        aria-label={t.addCharacter}
        onclick={() => void addCharacter()}
    >
        <PlusIcon size={18} />
    </button>

    <div class="nu-rail-list" role="list" aria-label={t.characters}>
        {#each tree as e, i (e.type === 'folder' ? 'f' + e.id : (e.type === 'char' ? 'c' + e.index : 'a' + e.chaId) + '#' + i)}
            {#if e.type === 'folder'}
                {@const open = !collapsed.includes(e.id)}
                {@const label = `${e.name} (${e.items.length})`}
                <button
                    type="button"
                    class="nu-rail-btn nu-rail-folder"
                    data-folder-id={e.id}
                    aria-expanded={open}
                    title={label}
                    aria-label={label}
                    onclick={() => toggleFolder(e.id)}
                    style:color={e.color && e.color !== 'default' ? `color-mix(in srgb, ${e.color} 60%, var(--nu-text-1))` : undefined}
                >
                    {#if open}<FolderOpenIcon size={18} />{:else}<FolderIcon size={18} />{/if}
                </button>
                {#if open}
                    <div class="nu-rail-folder-items" role="group" aria-label={e.name}>
                        {#each e.items as item, j ('c' + item.chaId + '#' + j)}
                            {@render charButton(item)}
                        {/each}
                    </div>
                {/if}
            {:else}
                {@render charButton(e)}
            {/if}
        {/each}
    </div>

    <div class="nu-rail-foot">
        <button
            type="button"
            class="nu-rail-btn"
            title={t.settings}
            aria-label={t.settings}
            aria-pressed={$settingsOpen}
            onclick={() => {
                SettingsMenuIndex.set(-1)
                settingsOpen.set(true)
            }}
        >
            <SettingsIcon size={18} />
        </button>
    </div>
</div>
