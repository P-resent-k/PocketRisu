<script lang="ts">
    import { onDestroy } from 'svelte'
    import { ArrowLeftIcon, BotIcon, ChevronDownIcon, PanelLeftIcon, PanelRightIcon } from '@lucide/svelte'
    import { language } from 'src/lang'
    import { DBState, selectedCharID } from 'src/ts/stores.svelte'
    import { deselectCharacter } from 'src/ts/characters'
    import ChatScreen from 'src/lib/ChatScreens/ChatScreen.svelte'
    import CharConfig from 'src/lib/SideBars/CharConfig.svelte'
    import Avatar from './Avatar.svelte'
    import ChatInspector from './ChatInspector.svelte'
    import ModelPopup from './ModelPopup.svelte'
    import { nuState, syncLayer, writePref, type InspectorTab } from './nav.svelte'
    import { activeChatModelName, chatPersonaName, chatPromptName } from './data.svelte'
    import { getNewUiLabels } from './i18n'

    interface Props {
        layout: 'wide' | 'narrow' | 'phone'
        dockInspector: boolean
    }
    let { layout, dockInspector }: Props = $props()

    const t = $derived(getNewUiLabels())

    const chara = $derived(DBState.db.characters[$selectedCharID])
    const chat = $derived(chara?.chats?.[chara.chatPage])
    const activeStackModel = $derived(activeChatModelName())
    const activeStackPreset = $derived(chatPromptName())
    const activeStackPersona = $derived(chatPersonaName())

    // Docked panel follows persisted preference; on phone/narrow it opens on demand.
    let floatingOpen = $state(false)
    const inspectorVisible = $derived(dockInspector ? nuState.inspectorOpen : floatingOpen)
    const inspectorMode = $derived<'docked' | 'overlay' | 'sheet'>(
        dockInspector ? 'docked' : layout === 'phone' ? 'sheet' : 'overlay'
    )

    $effect(() => {
        syncLayer('inspector', !dockInspector && floatingOpen, () => {
            floatingOpen = false
        })
    })
    $effect(() => {
        syncLayer('charEdit', nuState.charEdit, () => {
            nuState.charEdit = false
        })
    })

    // Effects stop with the component (e.g. Settings replaces it), so release here.
    onDestroy(() => {
        syncLayer('inspector', false, () => {})
        syncLayer('charEdit', false, () => {})
    })

    let seenRequest = nuState.inspectorRequest
    $effect(() => {
        const request = nuState.inspectorRequest
        if (request === seenRequest) return
        seenRequest = request
        nuState.charEdit = false
        openPanel()
    })

    function openPanel(tab?: InspectorTab) {
        if (tab) {
            nuState.inspectorTab = tab
            writePref('inspectorTab', tab)
        }
        if (dockInspector) {
            nuState.inspectorOpen = true
            writePref('inspector', 'open')
        } else {
            floatingOpen = true
        }
    }

    function togglePanel() {
        if (dockInspector) {
            nuState.inspectorOpen = !nuState.inspectorOpen
            writePref('inspector', nuState.inspectorOpen ? 'open' : 'closed')
        } else {
            floatingOpen = !floatingOpen
        }
    }

    function closePanel() {
        if (dockInspector) {
            nuState.inspectorOpen = false
            writePref('inspector', 'closed')
        } else {
            floatingOpen = false
        }
    }

    let modelAnchor = $state<{ top: number; left: number } | null>(null)
    let modelOpen = $state(false)

    function toggleModel(e: MouseEvent) {
        if (!modelOpen) {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
            const vw = window.innerWidth
            const vh = window.innerHeight
            const margin = 8
            const popupWidth = Math.min(420, Math.max(240, vw - margin * 2))
            // Align right edge to trigger when it fits inside viewport; otherwise align left edge,
            // and always clamp within [margin, vw - popupWidth - margin] so the popup never clips off-screen.
            const preferRightAlign = r.right - popupWidth >= margin
            const rawLeft = preferRightAlign ? r.right - popupWidth : r.left
            const left = Math.max(margin, Math.min(Math.round(rawLeft), Math.round(vw - popupWidth - margin)))
            const top = Math.max(margin, Math.min(Math.round(r.bottom + 4), Math.max(margin, vh - 180)))
            modelAnchor = { top, left }
        }
        modelOpen = !modelOpen
    }
</script>

<div class="nu-shell">
    <div class="nu-main">
        {#if nuState.charEdit}
            <header class="nu-topbar nu-chrome">
                <button type="button" class="nu-btn" onclick={() => (nuState.charEdit = false)}>
                    <ArrowLeftIcon size={18} aria-hidden="true" />{t.backToChat}
                </button>
                <div class="nu-topbar-title"><strong>{t.editCharacter}</strong></div>
                <span class="nu-spacer"></span>
            </header>
            <div class="nu-embed-scroll">
                <div class="nu-charedit" style="max-width:760px;margin:0 auto;padding:var(--nu-s-4)">
                    <CharConfig />
                </div>
            </div>
        {/if}

        <!-- Keep ChatScreen mounted while browsing expanded character editor or
             sheet inspector so returning to chat never re-parses the message DOM. -->
        <div class="nu-chat-stage" class:nu-chat-stage-hidden={nuState.charEdit}>
            <header class="nu-topbar nu-chrome nu-chat-topbar">
                {#if layout === 'phone'}
                    <button type="button" class="nu-btn nu-btn-icon" title={t.back} aria-label={t.back} onclick={() => deselectCharacter()}>
                        <ArrowLeftIcon size={18} />
                    </button>
                {:else if layout === 'narrow'}
                    <button
                        type="button"
                        class="nu-btn nu-btn-icon"
                        title={t.toggleSidebar}
                        aria-label={t.toggleSidebar}
                        aria-expanded={nuState.navOpen}
                        onclick={() => (nuState.navOpen = !nuState.navOpen)}
                    >
                        <PanelLeftIcon size={18} />
                    </button>
                {/if}

                {#if chara}
                    <Avatar image={chara.image} name={chara.name} />
                    <div class="nu-topbar-title">
                        <strong title={chara.name}>{chara.name}</strong>
                        <button type="button" class="nu-chat-switch" onclick={() => openPanel('chats')} title={t.switchChat}>
                            <span>{chat?.name || t.untitledChat}</span>
                            <ChevronDownIcon size={14} aria-hidden="true" />
                        </button>
                    </div>

                    {#if layout !== 'phone'}
                        <div class="nu-stack-pills">
                            {#if activeStackModel}
                                <button
                                    type="button"
                                    class="nu-pill nu-pill-model"
                                    title={`${language.model}: ${activeStackModel}`}
                                    onclick={toggleModel}
                                >
                                    {activeStackModel}
                                </button>
                            {/if}
                            {#if activeStackPreset}
                                <button
                                    type="button"
                                    class="nu-pill"
                                    title={`${language.presets}: ${activeStackPreset}`}
                                    onclick={() => openPanel('settings')}
                                >
                                    {activeStackPreset}
                                </button>
                            {/if}
                            {#if activeStackPersona}
                                <button
                                    type="button"
                                    class="nu-pill"
                                    title={`${language.persona}: ${activeStackPersona}`}
                                    onclick={() => openPanel('settings')}
                                >
                                    @{activeStackPersona}
                                </button>
                            {/if}
                        </div>
                    {/if}
                {/if}

                <span class="nu-spacer"></span>

                <button
                    type="button"
                    class="nu-btn nu-btn-icon"
                    title={t.changeModel}
                    aria-label={t.changeModel}
                    aria-haspopup="dialog"
                    aria-expanded={modelOpen}
                    data-nu-model-button
                    onclick={toggleModel}
                >
                    <BotIcon size={18} />
                </button>
                <button
                    type="button"
                    class="nu-btn nu-btn-icon"
                    title={t.openPanel}
                    aria-label={t.openPanel}
                    aria-pressed={inspectorVisible}
                    onclick={togglePanel}
                >
                    <PanelRightIcon size={18} />
                </button>
            </header>

            <div class="nu-chat-host">
                <ChatScreen />
            </div>
        </div>
    </div>

    {#if modelOpen && !nuState.charEdit}
        <ModelPopup anchor={modelAnchor} sheet={layout === 'phone'} onClose={() => (modelOpen = false)} />
    {/if}

    {#if inspectorVisible && !nuState.charEdit}
        {#if inspectorMode === 'overlay'}
            <button type="button" class="nu-scrim" aria-label={t.closePanel} onclick={closePanel}></button>
        {/if}
        <ChatInspector
            mode={inspectorMode}
            onClose={closePanel}
            onPicked={() => {
                if (!dockInspector) floatingOpen = false
            }}
            onExpand={() => (nuState.charEdit = true)}
        />
    {/if}
</div>
