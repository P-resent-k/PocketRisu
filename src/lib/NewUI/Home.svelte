<script lang="ts">
    import { DBState, openCharacterManager } from 'src/ts/stores.svelte'
    import { addCharacter, changeChar } from 'src/ts/characters'
    import { makeAgoText } from 'src/ts/util'
    import Avatar from './Avatar.svelte'
    import { recentCharacters } from './data.svelte'
    import { nuState, setNavCollapsed } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        compact?: boolean
    }
    let { compact = false }: Props = $props()

    const t = $derived(getNewUiLabels())

    const recent = $derived.by(() => {
        void DBState.db.characters?.length
        return recentCharacters(9)
    })
    const first = $derived(recent[0])
    const rest = $derived(recent.slice(1))

    const firstChat = $derived.by(() => {
        if (!first) return null
        const c = DBState.db.characters[first.index]
        return c?.chats?.[c.chatPage] ?? null
    })

    const snippet = $derived.by(() => {
        const chat = firstChat
        if (!chat || chat._placeholder) return ''
        const last = chat.message?.[chat.message.length - 1]
        if (!last?.data) return ''
        const text = last.data
            .replace(/<[^>]*>/g, ' ')
            .replace(/\{\{[^}]*\}\}/g, '')
            .replace(/\s+/g, ' ')
            .trim()
        return text.length > 180 ? text.slice(0, 180) + '…' : text
    })
</script>

<div class="nu-scroll nu-chrome" style="flex:1">
    <div class="nu-page">
        <section class="nu-section" aria-labelledby="nu-continue-h">
            <h1 class="nu-h1" id="nu-continue-h">{t.continueTitle}</h1>
            {#if first}
                <div class="nu-continue" data-cha-id={first.chaId}>
                    <Avatar image={first.image} name={first.name} size="xl" />
                    <div class="nu-continue-text">
                        <strong title={first.name}>{first.name}</strong>
                        <span class="nu-faint">
                            {firstChat?.name || t.untitledChat}{#if first.last}{' · '}{makeAgoText(first.last)}{/if}
                        </span>
                        {#if snippet}<span class="nu-continue-snippet">{snippet}</span>{/if}
                    </div>
                    <button type="button" class="nu-btn nu-btn-primary" onclick={() => changeChar(first.index)}>
                        {t.continueChat}
                    </button>
                </div>
            {:else}
                <div class="nu-empty" style="padding:0">
                    <span>{(DBState.db.characters?.length ?? 0) > 0 ? t.noRecent : t.noCharacters}</span>
                    {#if (DBState.db.characters?.length ?? 0) > 0}
                        <button
                            type="button"
                            class="nu-btn nu-btn-primary"
                            onclick={() => {
                                nuState.mobileTab = 'characters'
                                nuState.navOpen = true
                                setNavCollapsed(false)
                            }}
                        >
                            {t.pickCharacter}
                        </button>
                    {:else}
                        <button type="button" class="nu-btn nu-btn-primary" onclick={() => void addCharacter()}>
                            {t.addCharacter}
                        </button>
                    {/if}
                </div>
            {/if}
        </section>

        {#if rest.length > 0}
            <section class="nu-section" aria-labelledby="nu-recent-h">
                <h2 class="nu-h2" id="nu-recent-h">{t.recent}</h2>
                <div class="nu-recent-grid">
                    {#each rest as c (c.index)}
                        <button
                            type="button"
                            class="nu-row nu-row-rich"
                            data-cha-id={c.chaId}
                            onclick={() => changeChar(c.index)}
                        >
                            <Avatar image={c.image} name={c.name} size="lg" />
                            <span class="nu-row-main">
                                <span class="nu-row-title">{c.name}</span>
                                <span class="nu-row-meta">{makeAgoText(c.last)}</span>
                            </span>
                        </button>
                    {/each}
                </div>
            </section>
        {/if}

        {#if !compact}
            <div class="nu-actions">
                <button type="button" class="nu-btn nu-btn-secondary" onclick={() => void addCharacter()}>{t.addCharacter}</button>
                <button type="button" class="nu-btn" onclick={() => openCharacterManager.set(true)}>{t.characterManager}</button>
            </div>
        {/if}
    </div>
</div>
