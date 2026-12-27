<script lang="ts">
    import { ChevronDownIcon, ChevronRightIcon, PlusIcon, SearchIcon, FolderCogIcon } from '@lucide/svelte'
    import { DBState, openCharacterManager, selectedCharID, settingsOpen } from 'src/ts/stores.svelte'
    import { addCharacter, changeChar } from 'src/ts/characters'
    import { promptActivateCharacter } from 'src/ts/characterArchive'
    import { makeAgoText } from 'src/ts/util'
    import Avatar from './Avatar.svelte'
    import { buildCharacterTree, matches, type ArchivedEntry, type CharEntry, type ListEntry } from './data.svelte'
    import { readPref, writePref } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        onPick?: () => void
    }
    let { onPick = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())

    let query = $state('')
    let order = $state<'mine' | 'recent'>(readPref('charOrder', 'mine') === 'recent' ? 'recent' : 'mine')
    let collapsed = $state<string[]>(safeParse(readPref('collapsedFolders', '[]')))

    function safeParse(s: string): string[] {
        try {
            const v = JSON.parse(s)
            return Array.isArray(v) ? v : []
        } catch {
            return []
        }
    }

    const tree = $derived.by(() => {
        void DBState.db.characterOrder
        void DBState.db.characters?.length
        void DBState.db.nodeOnlyHiddenCharacterIds
        return buildCharacterTree()
    })

    function entryKey(e: ListEntry): string {
        return e.type === 'folder' ? 'f' + e.id : e.type === 'char' ? 'c' + e.index : 'a' + e.chaId
    }

    function keyed<T extends ListEntry>(list: T[]): { e: T; key: string }[] {
        const seen = new Map<string, number>()
        return list.map((e) => {
            const base = entryKey(e)
            const n = seen.get(base) ?? 0
            seen.set(base, n + 1)
            return { e, key: n === 0 ? base : base + '#' + n }
        })
    }

    const flat = $derived.by(() => {
        const seen = new Set<string>()
        return tree
            .flatMap((e) => (e.type === 'folder' ? e.items : [e]))
            .filter((e) => {
                const k = entryKey(e)
                if (seen.has(k)) return false
                seen.add(k)
                return true
            })
    })

    const keyedTree = $derived(keyed(tree))
    const hasFolders = $derived(tree.some((e) => e.type === 'folder'))

    const filtered = $derived.by(() => {
        if (query) return flat.filter((e) => matches(e.name, query))
        if (order === 'recent') {
            return flat
                .filter((e): e is CharEntry => e.type === 'char')
                .map((e) => ({ ...e, last: DBState.db.characters[e.index]?.lastInteraction ?? 0 }))
                .sort((a, b) => b.last - a.last)
        }
        return null
    })

    function setOrder(v: 'mine' | 'recent') {
        order = v
        writePref('charOrder', v)
    }

    function toggleFolder(id: string) {
        collapsed = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
        writePref('collapsedFolders', JSON.stringify(collapsed))
    }

    function pick(e: CharEntry | ArchivedEntry) {
        settingsOpen.set(false)
        if (e.type === 'char') changeChar(e.index)
        else void promptActivateCharacter(e.chaId, {})
        onPick()
    }
</script>

{#snippet row(e: CharEntry | ArchivedEntry, indent: boolean)}
    <button
        type="button"
        class="nu-row"
        class:nu-indent={indent}
        class:nu-row-dim={e.type === 'archived'}
        data-cha-id={e.chaId}
        aria-current={e.type === 'char' && $selectedCharID === e.index ? 'true' : undefined}
        onclick={() => pick(e)}
    >
        <Avatar image={e.image} name={e.name} />
        <span class="nu-row-main">
            <span class="nu-row-title">{e.name || '—'}</span>
        </span>
        {#if e.type === 'archived'}
            <span class="nu-row-trail">{t.archived}</span>
        {:else if order === 'recent' && !query && (DBState.db.characters[e.index]?.lastInteraction ?? 0) > 0}
            <span class="nu-row-trail">{makeAgoText(DBState.db.characters[e.index].lastInteraction)}</span>
        {/if}
    </button>
{/snippet}

<div class="nu-charlist" style="display:flex;flex-direction:column;min-height:0;flex:1">
    <div style="display:flex;flex-direction:column;gap:var(--nu-s-2);padding:0 var(--nu-s-3) var(--nu-s-2)">
        <label class="nu-field">
            <SearchIcon size={16} aria-hidden="true" />
            <span class="nu-visually-hidden">{t.searchCharacters}</span>
            <input
                type="search"
                bind:value={query}
                placeholder={t.searchCharacters}
                onkeydown={(ev) => {
                    if (ev.key === 'Enter' && filtered && filtered.length > 0) pick(filtered[0])
                    if (ev.key === 'Escape' && query) {
                        query = ''
                        ev.stopPropagation()
                    }
                }}
            />
        </label>
        {#if !query}
            <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--nu-s-2)">
                <div class="nu-seg" role="group" aria-label={t.sortOrder}>
                    <button type="button" aria-pressed={order === 'mine'} onclick={() => setOrder('mine')}>{t.orderMine}</button>
                    <button type="button" aria-pressed={order === 'recent'} onclick={() => setOrder('recent')}>{t.orderRecent}</button>
                </div>
                <div style="display:flex;align-items:center;gap:4px">
                    <button
                        type="button"
                        class="nu-btn nu-btn-icon nu-btn-sm"
                        title={t.characterManager}
                        aria-label={t.characterManager}
                        onclick={() => {
                            openCharacterManager.set(true)
                            onPick()
                        }}
                    >
                        <FolderCogIcon size={16} />
                    </button>
                    <button
                        type="button"
                        class="nu-btn nu-btn-icon nu-btn-sm"
                        title={t.addCharacter}
                        aria-label={t.addCharacter}
                        onclick={() => {
                            void addCharacter()
                            onPick()
                        }}
                    >
                        <PlusIcon size={16} />
                    </button>
                </div>
            </div>
        {/if}
    </div>

    <div class="nu-scroll" style="flex:1">
        <div class="nu-list">
            {#if flat.length === 0 && !hasFolders}
                <div class="nu-empty">
                    <span>{t.noCharacters}</span>
                    <button
                        type="button"
                        class="nu-btn nu-btn-primary"
                        onclick={() => {
                            void addCharacter()
                            onPick()
                        }}
                    >
                        {t.addCharacter}
                    </button>
                </div>
            {:else if filtered}
                {#each filtered as e (entryKey(e))}
                    {@render row(e, false)}
                {:else}
                    <div class="nu-empty">
                        <span>{t.noMatch(query)}</span>
                        <button type="button" class="nu-btn nu-btn-secondary" onclick={() => (query = '')}>{t.clearSearch}</button>
                    </div>
                {/each}
            {:else}
                {#each keyedTree as { e, key } (key)}
                    {#if e.type === 'folder'}
                        {@const open = !collapsed.includes(e.id)}
                        <button
                            type="button"
                            class="nu-row"
                            data-folder-id={e.id}
                            aria-expanded={open}
                            onclick={() => toggleFolder(e.id)}
                        >
                            {#if open}<ChevronDownIcon size={16} aria-hidden="true" />{:else}<ChevronRightIcon size={16} aria-hidden="true" />{/if}
                            <span
                                class="nu-folder-dot"
                                style:background={e.color && e.color !== 'default' ? `color-mix(in srgb, ${e.color} 60%, var(--nu-bg-3))` : undefined}
                            ></span>
                            <span class="nu-row-title" style="font-weight:var(--nu-weight-medium)">{e.name}</span>
                            <span class="nu-row-trail">{e.items.length}</span>
                        </button>
                        {#if open}
                            {#each keyed(e.items) as { e: item, key: itemKey } (itemKey)}
                                {@render row(item, true)}
                            {/each}
                        {/if}
                    {:else}
                        {@render row(e, false)}
                    {/if}
                {/each}
            {/if}
        </div>
    </div>
</div>
