<script lang="ts">
    import {
        BookmarkIcon,
        CodeIcon,
        Maximize2Icon,
        MessagesSquareIcon,
        PackageIcon,
        PencilIcon,
        SettingsIcon,
        SlidersHorizontalIcon,
        XIcon,
    } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { bookmarkListOpen, DBState, selectedCharID } from 'src/ts/stores.svelte'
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

    const chara = $derived(DBState.db.characters[$selectedCharID])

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
        <div class="nu-inspector-chats">
            <SideChatList bind:chara={DBState.db.characters[$selectedCharID]} embedded onPick={onPicked} />
        </div>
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
