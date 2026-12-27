<script lang="ts">
    import {
        ArrowLeftIcon,
        BookmarkIcon,
        CodeIcon,
        Maximize2Icon,
        MessagesSquareIcon,
        PackageIcon,
        PencilIcon,
        PlusIcon,
        SearchIcon,
        SettingsIcon,
        SlidersHorizontalIcon,
        XIcon,
    } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { bookmarkListOpen, DBState, selectedCharID } from 'src/ts/stores.svelte'
    import { changeChatTo } from 'src/ts/globalApi.svelte'
    import { makeAgoText } from 'src/ts/util'
    import ModelBind from 'src/lib/SideBars/ModelBind.svelte'
    import PromptBind from 'src/lib/SideBars/PromptBind.svelte'
    import PersonaBind from 'src/lib/SideBars/PersonaBind.svelte'
    import MemoryBind from 'src/lib/SideBars/MemoryBind.svelte'
    import Toggles from 'src/lib/SideBars/Toggles.svelte'
    import SideChatList from 'src/lib/SideBars/SideChatList.svelte'
    import CharConfig from 'src/lib/SideBars/CharConfig.svelte'
    import ModuleChatMenu from 'src/lib/Setting/Pages/Module/ModuleChatMenu.svelte'
    import { openSettings, SettingsRoute } from 'src/ts/routing'
    import InspectorPlugins from './InspectorPlugins.svelte'
    import { createNewChat, matches } from './data.svelte'
    import { INSPECTOR_TABS, nuState, writePref, type InspectorTab } from './nav.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        mode: 'docked' | 'overlay' | 'sheet'
        onClose: () => void
        onPicked?: () => void
        onExpand?: () => void
    }
    let { mode, onClose, onPicked = () => {}, onExpand = () => {} }: Props = $props()

    const t = $derived(getNewUiLabels())

    let manage = $state(false)
    let query = $state('')

    const chara = $derived(DBState.db.characters[$selectedCharID])
    const chats = $derived((chara?.chats ?? []).map((c, i) => ({ c, i })))
    const shown = $derived(query ? chats.filter((x) => matches(x.c.name ?? '', query)) : chats)

    const tabInfo: Record<InspectorTab, { icon: typeof PencilIcon; label: () => string }> = {
        settings: { icon: SlidersHorizontalIcon, label: () => t.chatSettings },
        chats: { icon: MessagesSquareIcon, label: () => t.chats },
        character: { icon: PencilIcon, label: () => t.editCharacter },
        modules: { icon: PackageIcon, label: () => language.modules },
        plugins: { icon: CodeIcon, label: () => t.pluginsTab },
    }

    function setTab(tab: InspectorTab) {
        nuState.inspectorTab = tab
        writePref('inspectorTab', tab)
    }

    function pickChat(i: number) {
        changeChatTo(i)
        onPicked()
    }
</script>

<aside
    class="nu-inspector nu-chrome"
    class:nu-inspector-overlay={mode === 'overlay'}
    class:nu-inspector-sheet={mode === 'sheet'}
    aria-label={t.openPanel}
>
    <div class="nu-tabs" role="tablist">
        {#each INSPECTOR_TABS as tab (tab)}
            {@const Icon = tabInfo[tab].icon}
            <button
                type="button"
                class="nu-tab nu-tab-icon"
                role="tab"
                data-nu-inspector-tab={tab}
                aria-selected={nuState.inspectorTab === tab}
                title={tabInfo[tab].label()}
                aria-label={tabInfo[tab].label()}
                onclick={() => setTab(tab)}
            >
                <Icon size={18} aria-hidden="true" />
            </button>
        {/each}
        <span class="nu-spacer"></span>
        <button type="button" class="nu-btn nu-btn-icon" title={t.closePanel} aria-label={t.closePanel} onclick={onClose}>
            <XIcon size={18} />
        </button>
    </div>

    {#if !chara}
        <div class="nu-empty">{t.noCharacterOpen}</div>
    {:else if nuState.inspectorTab === 'chats'}
        {#if manage}
            <div class="nu-inspector-body">
                <div class="nu-classic-embed">
                    <button type="button" class="nu-btn nu-btn-sm" style="align-self:flex-start" onclick={() => (manage = false)}>
                        <ArrowLeftIcon size={16} aria-hidden="true" />{t.backToList}
                    </button>
                    <SideChatList bind:chara={DBState.db.characters[$selectedCharID]} />
                </div>
            </div>
        {:else}
            <div style="display:flex;flex-direction:column;gap:var(--nu-s-2);padding:var(--nu-s-3) var(--nu-s-3) var(--nu-s-1)">
                <button
                    type="button"
                    class="nu-btn nu-btn-secondary"
                    style="justify-content:flex-start;width:100%"
                    onclick={() => createNewChat(onPicked)}
                >
                    <PlusIcon size={16} aria-hidden="true" />{t.newChat}
                </button>
                {#if chats.length > 8}
                    <label class="nu-field">
                        <SearchIcon size={16} aria-hidden="true" />
                        <span class="nu-visually-hidden">{t.searchChats}</span>
                        <input type="search" bind:value={query} placeholder={t.searchChats} />
                    </label>
                {/if}
            </div>

            <div class="nu-inspector-body" style="padding-top:0">
                <div class="nu-list">
                    {#each shown as { c, i } (i + ':' + (c.id ?? ''))}
                        <button
                            type="button"
                            class="nu-row nu-row-rich"
                            data-chat-id={c.id}
                            data-chat-index={i}
                            aria-current={chara.chatPage === i ? 'true' : undefined}
                            onclick={() => pickChat(i)}
                        >
                            <span class="nu-row-main">
                                <span class="nu-row-title">{c.name || t.untitledChat}</span>
                                <span class="nu-row-meta">
                                    {#if !c._placeholder}{t.messageCount(c.message?.length ?? 0)}{/if}{#if !c._placeholder && c.lastDate}{' · '}{/if}{#if c.lastDate}{makeAgoText(c.lastDate)}{/if}
                                </span>
                            </span>
                        </button>
                    {:else}
                        <div class="nu-empty">{t.noMatchChats}</div>
                    {/each}
                </div>
            </div>

            <div class="nu-inspector-foot">
                <button type="button" class="nu-btn nu-btn-sm nu-btn-block" onclick={() => (manage = true)}>
                    {t.manageChats}
                </button>
            </div>
        {/if}
    {:else if nuState.inspectorTab === 'character'}
        <div class="nu-inspector-sub">
            <button type="button" class="nu-btn nu-btn-sm" onclick={onExpand}>
                <Maximize2Icon size={16} aria-hidden="true" />{t.expandView}
            </button>
        </div>
        <div class="nu-inspector-body">
            <div class="nu-charedit nu-charedit-panel">
                <CharConfig />
            </div>
        </div>
    {:else if nuState.inspectorTab === 'modules'}
        <div class="nu-inspector-body">
            <div class="nu-classic-embed">
                <ModuleChatMenu embedded close={() => onPicked()} />
            </div>
        </div>
    {:else if nuState.inspectorTab === 'plugins'}
        <div class="nu-inspector-body">
            <InspectorPlugins onPick={onPicked} />
        </div>
        <div class="nu-inspector-foot">
            <button
                type="button"
                class="nu-btn nu-btn-sm nu-btn-block"
                onclick={() => {
                    openSettings(SettingsRoute.Plugin)
                    onPicked()
                }}
            >
                <SettingsIcon size={16} aria-hidden="true" />{t.managePlugins}
            </button>
        </div>
    {:else}
        <div class="nu-inspector-body">
            <div class="nu-classic-embed">
                {#if chara?.chats?.[chara.chatPage]}
                    <div class="flex flex-col gap-1">
                        <label class="text-[11px] text-textcolor2 px-1" for="nu-inspector-authors-note">
                            {language.authorNote}
                        </label>
                        <textarea
                            id="nu-inspector-authors-note"
                            rows="3"
                            bind:value={DBState.db.characters[$selectedCharID].chats[DBState.db.characters[$selectedCharID].chatPage].note}
                            placeholder={t.authorsNotePlaceholder}
                            class="w-full rounded-md border border-darkborderc bg-darkbg px-2.5 py-1.5 text-xs text-textcolor resize-y outline-hidden focus:border-primary"
                        ></textarea>
                    </div>
                {/if}
                <ModelBind />
                <PromptBind />
                <PersonaBind />
                <MemoryBind />
                <Toggles bind:chara={DBState.db.characters[$selectedCharID]} noContainer />
            </div>
        </div>
        <div class="nu-inspector-foot">
            <button
                type="button"
                class="nu-btn nu-btn-sm nu-btn-block"
                onclick={() => {
                    $bookmarkListOpen = true
                    onPicked()
                }}
            >
                <BookmarkIcon size={15} aria-hidden="true" />{language.bookmarks}
            </button>
        </div>
    {/if}
</aside>
