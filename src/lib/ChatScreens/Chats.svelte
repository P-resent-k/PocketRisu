<script lang="ts">
    import type { character, Message, StreamingDisplayOptimizationMode } from 'src/ts/storage/database.svelte';
    import { mount, onDestroy, unmount, untrack, type ComponentProps } from 'svelte';
    import Chat from './Chat.svelte';
    import { getCharImage } from 'src/ts/characters';
    import { createSimpleCharacter, DBState, selectedCharID, ReloadChatPointer } from 'src/ts/stores.svelte';
    import { chatFoldedStateMessageIndex } from 'src/ts/globalApi.svelte';
    import { get } from 'svelte/store';
    import { scrollWithinContainer } from './scrollWithin';
    import { createOffscreenSkipper, revealMessage, type OffscreenSkipper } from 'src/ts/gui/offscreenMessages';

    // Progressive fresh-render reveal: mount only the newest viewport slice on
    // frame 1 so switching chats paints immediately (low INP), then mount older
    // messages above the viewport in bounded batches after each paint (0 CLS in
    // flex-col-reverse).
    const REVEAL_FIRST_CHARS = 24_000;
    const REVEAL_FIRST_ROWS = 8;
    const REVEAL_STEP_CHARS = 180_000;
    const REVEAL_BATCH_ROWS = 12;

    let revealUntil = -1;
    let revealBatchFrom = -1;
    let revealLoadPages = 0;
    let revealTick = $state(0);
    let revealBatchPending = false;
    let revealHandle: { raf: number; timer: ReturnType<typeof setTimeout> | null } | null = null;

    const cancelReveal = () => {
        if (revealHandle) {
            cancelAnimationFrame(revealHandle.raf);
            if (revealHandle.timer) clearTimeout(revealHandle.timer);
        }
        revealHandle = null;
        revealUntil = -1;
    };

    const revealBoundary = (from: number, floor: number, budget: number, maxRows: number) => {
        const cappedFloor = Math.max(floor, from - maxRows + 1);
        let chars = 0;
        let i = from;
        for (; i > cappedFloor; i--) {
            const d = messages[i]?.data;
            chars += typeof d === 'string' ? d.length : 0;
            if (chars >= budget) break;
        }
        return i;
    };

    const scheduleReveal = (floor: number) => {
        const handle = { raf: 0, timer: null as ReturnType<typeof setTimeout> | null };
        revealHandle = handle;
        handle.raf = requestAnimationFrame(() => {
            handle.timer = setTimeout(() => {
                if (revealHandle !== handle) return;
                revealHandle = null;
                const next = revealBoundary(revealUntil - 1, floor, REVEAL_STEP_CHARS, REVEAL_BATCH_ROWS);
                revealBatchFrom = revealUntil;
                revealUntil = next <= floor ? -1 : next;
                if (revealUntil !== -1) scheduleReveal(floor);
                revealBatchPending = true;
                revealTick++;
            }, 0);
        });
    };

    const getCurrentChatRoomId = () => {
        const charId = get(selectedCharID);
        if (charId < 0) return null;
        const char = DBState.db.characters[charId];
        if (!char) return null;
        return char.chats?.[char.chatPage]?.id ?? null;
    };

    let {
        messages,
        currentCharacter,
        onReroll,
        onNextSwipe = () => {},
        unReroll,
        onDeleteSwipe = () => {},
        currentUsername,
        userIcon,
        loadPages,
        userIconPortrait,
        hasNewUnreadMessage = $bindable(false)
    }:{
        messages: Message[]
        currentCharacter: character
        onReroll: () => void
        onNextSwipe?: () => void
        unReroll: () => void
        onDeleteSwipe?: () => void
        currentUsername: string
        userIcon: string
        loadPages: number
        userIconPortrait?: boolean
        hasNewUnreadMessage?: boolean
    } = $props();

    let chatBody: HTMLDivElement;
    let offscreenSkipper: OffscreenSkipper | null = null;
    const ensureOffscreenSkipper = () => {
        if (offscreenSkipper || !chatBody?.parentElement) return;
        offscreenSkipper = createOffscreenSkipper({ scroller: chatBody.parentElement });
    };

    type ChatInstance = {
        updateStreamingDisplay?: (state: {
            isOptimizedStreamingMessage: boolean
            streamingOptimizationMode: StreamingDisplayOptimizationMode
            rawStreamingText: string
        }) => void
        updateRerollTarget?: (state: {
            rerollIcon: boolean|'dynamic'|'force'
            onNextSwipe: () => void
            onDeleteSwipe: () => void
            currentPage: number
            totalPages: number
        }) => void
    }

    // Stable per-index rows avoid hashing full message strings on every update.
    type ChatProps = ComponentProps<typeof Chat>;
    type Row = {
        element: HTMLDivElement
        inst: ChatInstance | null
        pendingProps: ChatProps | null
        mountedFar: boolean
        destroyed: boolean
        text: string
        id: string | undefined
        role: Message['role']
        comment: Message['isComment']
        disabled: Message['disabled']
        large: boolean
        reload: number
        swipe: number
        swipeCount: number
        seen: number
        mode: StreamingDisplayOptimizationMode
        active: boolean
        streaming: boolean
        reroll: boolean
    }

    const rows = new Map<number, Row>();
    let pass = 0;
    let serial = 0;
    let componentDestroyed = false;
    let pendingMounts: Row[] = [];
    let mountFlushScheduled = false;

    const charImage = $derived(getCharImage(currentCharacter.image, 'css'));
    const userImage = $derived(getCharImage(userIcon, 'css'));
    const simpleChar = $derived(createSimpleCharacter(currentCharacter));

    // Mount Chat instances from a microtask (outside Chats's $effect) so each
    // Chat component_root starts with parent === null. Mounting synchronously
    // inside $effect attaches Chat's ROOT_EFFECT as a child of the $effect; if
    // a sibling $effect dirties a signal read by Chat before this $effect
    // re-runs, Svelte's destroy_effect_children() detaches Chat's root while
    // its CLEAN bit is still 0, permanently freezing all local $state updates
    // (editMode, translated, partial edit) on that row.
    const flushPendingMounts = () => {
        mountFlushScheduled = false;
        if (componentDestroyed) {
            pendingMounts.length = 0;
            return;
        }
        while (pendingMounts.length > 0) {
            const batch = pendingMounts;
            pendingMounts = [];
            for (const row of batch) {
                if (componentDestroyed || row.destroyed || row.inst || !row.pendingProps) continue;
                const props = row.pendingProps;
                row.pendingProps = null;
                row.inst = mount(Chat, {
                    target: row.element,
                    props,
                });
                offscreenSkipper?.observe(row.element, row.mountedFar);
            }
        }
    };

    const scheduleMount = (row: Row) => {
        pendingMounts.push(row);
        if (!mountFlushScheduled) {
            mountFlushScheduled = true;
            queueMicrotask(flushPendingMounts);
        }
    };

    function releaseRow(row: Row) {
        row.destroyed = true;
        row.pendingProps = null;
        if (row.inst) {
            unmount(row.inst);
            row.inst = null;
        }
        offscreenSkipper?.unobserve(row.element);
        row.element.remove();
    }

    const applyStreamingDisplay = (row: Row, state: {
        isOptimizedStreamingMessage: boolean
        streamingOptimizationMode: StreamingDisplayOptimizationMode
        rawStreamingText: string
    }) => {
        if (row.inst) {
            row.inst.updateStreamingDisplay?.(state);
        } else if (row.pendingProps) {
            row.pendingProps.isOptimizedStreamingMessage = state.isOptimizedStreamingMessage;
            row.pendingProps.streamingOptimizationMode = state.streamingOptimizationMode;
            row.pendingProps.rawStreamingText = state.rawStreamingText;
        }
    };

    const applyRerollTarget = (row: Row, state: ReturnType<typeof rerollTargetState>) => {
        if (row.inst) {
            row.inst.updateRerollTarget?.(state);
        } else if (row.pendingProps) {
            Object.assign(row.pendingProps, state);
        }
    };

    const rerollTargetState = (message: Message, isRerollTarget: boolean) => isRerollTarget ? {
        rerollIcon: 'force' as const,
        onNextSwipe,
        onDeleteSwipe,
        currentPage: (message.swipeId ?? 0) + 1,
        totalPages: message.swipes?.length ?? 1,
    } : {
        rerollIcon: false as const,
        onNextSwipe: () => {},
        onDeleteSwipe: () => {},
        currentPage: 1,
        totalPages: 1,
    };

    const updateChatBody = () => {
        if (!chatBody) {
            return;
        }

        let previous: HTMLDivElement | null = null;
        pass++;
        let visibleCount = 0;
        let loadStart = messages.length - 1;
        let loadEnd = messages.length - loadPages;
        const currentChat = currentCharacter.chats?.[currentCharacter.chatPage];
        const configuredPerformanceMode = DBState.db.streamingDisplayOptimizationMode ?? 'off';
        const performanceMode = currentChat?.isStreaming
            ? currentChat.activeStreamingDisplayOptimizationMode ?? configuredPerformanceMode
            : configuredPerformanceMode;
        const activeStreamingIndex = performanceMode !== 'off' && currentChat?.isStreaming
            ? messages.length - 1
            : -1;

        // Find the last real (non-comment, non-disabled) char message index
        // Only show reroll if it's the actual last non-disabled message
        let lastRealCharIdx = -1;
        let lastNonDisabledIdx = -1;
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i] && !messages[i].isComment && !messages[i].disabled) {
                lastNonDisabledIdx = i;
                break;
            }
        }
        if (lastNonDisabledIdx >= 0 && messages[lastNonDisabledIdx]?.role === 'char') {
            lastRealCharIdx = lastNonDisabledIdx;
        }

        if (chatFoldedStateMessageIndex.index !== -1) {
            loadStart = chatFoldedStateMessageIndex.index;
            loadEnd = Math.max(0, chatFoldedStateMessageIndex.index - loadPages);
        }
        loadStart = Math.min(loadStart, messages.length - 1);

        const reloadPointerMap = get(ReloadChatPointer);
        const currentChatRoomId = getCurrentChatRoomId();
        const freshRender = rows.size === 0 || currentChatRoomId !== previousChatRoomId;

        const stagedBatch = revealBatchPending;
        revealBatchPending = false;
        const batchFrom = revealBatchFrom;
        const floor = Math.max(0, loadEnd);

        if (revealUntil !== -1 && loadPages !== revealLoadPages) {
            cancelReveal();
        }
        if (freshRender) {
            cancelReveal();
            if (loadStart >= floor && Number.isFinite(loadPages)) {
                const first = untrack(() => revealBoundary(loadStart, floor, REVEAL_FIRST_CHARS, REVEAL_FIRST_ROWS));
                if (first > floor) {
                    revealUntil = first;
                    revealLoadPages = loadPages;
                    scheduleReveal(floor);
                }
            }
        }
        if (revealUntil !== -1) {
            loadEnd = Math.max(loadEnd, revealUntil);
        }

        let charsFromNewest = 0;

        for (let i = loadStart; i >= loadEnd; i--) {
            if (i < 0) break;
            const message = messages[i];
            if (!message) continue;
            const charsBefore = charsFromNewest;
            const activeStreamingMessage = i === activeStreamingIndex && message.role === 'char';
            const isStreaming = currentChat?.isStreaming === true && i === messages.length - 1 && message.role === 'char';
            const text = activeStreamingMessage ? untrack(() => message.data) : message.data;
            charsFromNewest += typeof text === 'string' ? text.length : 0;
            const messageLargePortrait = message.role === 'user'
                ? (userIconPortrait ?? false)
                : ((currentCharacter as character).largePortrait ?? false);
            const reloadPointer = reloadPointerMap[i] ?? 0;
            const isRerollTarget = i === lastRealCharIdx;
            const swipe = message.swipeId ?? 0;
            const swipeCount = message.swipes?.length ?? 0;
            visibleCount++;

            const row = rows.get(i);
            const canReuse = !!row && !freshRender
                && row.id === message.chatId
                && row.role === message.role
                && row.comment === message.isComment
                && row.large === messageLargePortrait
                && row.disabled === message.disabled
                && row.reload === reloadPointer
                && row.streaming === isStreaming
                && (activeStreamingMessage ? row.active : (row.text === text && !row.active));

            if (!canReuse) {
                const b = document.createElement('div');
                b.setAttribute('x-hashed', String(++serial));
                b.classList.add('chat-message-container');
                b.dataset.risuRow = String(i);
                // Evaluate all reactive props synchronously inside $effect so
                // dependency tracking is preserved before deferred mount().
                const mountProps: ChatProps = {
                    message: text,
                    isLastMemory: false,
                    idx: i,
                    totalLength: messages.length,
                    img: message.role === 'user' ? userImage : charImage,
                    onReroll: onReroll,
                    unReroll: unReroll,
                    ...rerollTargetState(message, isRerollTarget),
                    character: simpleChar,
                    largePortrait: messageLargePortrait,
                    messageGenerationInfo: message.generationInfo,
                    role: message.role,
                    isStreaming,
                    name: message.role === 'user' ? currentUsername : currentCharacter.name,
                    isComment: message.isComment ?? false,
                    disabled: message.disabled ?? false,
                    isOptimizedStreamingMessage: activeStreamingMessage,
                    streamingOptimizationMode: performanceMode,
                    rawStreamingText: text,
                };
                chatBody.insertBefore(b, previous ? previous.nextSibling : chatBody.firstChild);
                previous = b;
                if (row) releaseRow(row);
                const mountedFar = (stagedBatch && i < batchFrom) || (freshRender && charsBefore >= REVEAL_FIRST_CHARS);
                const newRow: Row = {
                    element: b,
                    inst: null,
                    pendingProps: mountProps,
                    mountedFar,
                    destroyed: false,
                    text,
                    id: message.chatId,
                    role: message.role,
                    comment: message.isComment,
                    disabled: message.disabled,
                    large: messageLargePortrait,
                    reload: reloadPointer,
                    swipe,
                    swipeCount,
                    seen: pass,
                    mode: performanceMode,
                    active: activeStreamingMessage,
                    streaming: isStreaming,
                    reroll: isRerollTarget,
                };
                rows.set(i, newRow);
                scheduleMount(newRow);
            } else {
                // Keep DOM order consistent if newer rows were inserted ahead of this row.
                const expectedNext = previous ? previous.nextSibling : chatBody.firstChild;
                if (row.element !== expectedNext) {
                    chatBody.insertBefore(row.element, expectedNext);
                }
                previous = row.element;
                row.seen = pass;
                if (activeStreamingMessage && (row.text !== text || row.mode !== performanceMode || !row.active)) {
                    row.text = text;
                    row.mode = performanceMode;
                    row.active = true;
                    applyStreamingDisplay(row, {
                        isOptimizedStreamingMessage: true,
                        streamingOptimizationMode: performanceMode,
                        rawStreamingText: text,
                    });
                }
                if (row.reroll !== isRerollTarget || row.swipe !== swipe || row.swipeCount !== swipeCount) {
                    row.reroll = isRerollTarget;
                    row.swipe = swipe;
                    row.swipeCount = swipeCount;
                    // A message that stopped being the reroll target must also drop its
                    // swipe-delete control: onDeleteSwipe acts on the current last message.
                    applyRerollTarget(row, rerollTargetState(message, isRerollTarget));
                }
            }
        }

        if (visibleCount < rows.size) {
            for (const [index, row] of rows) {
                if (row.seen === pass) continue;
                releaseRow(row);
                rows.delete(index);
            }
        }

        offscreenSkipper?.setNewest(chatBody.firstElementChild);
    };

    onDestroy(() => {
        console.log('Unmounting Chats');
        componentDestroyed = true;
        pendingMounts.length = 0;
        cancelReveal();
        offscreenSkipper?.destroy();
        offscreenSkipper = null;
        for (const row of rows.values()) {
            row.destroyed = true;
            row.pendingProps = null;
            if (row.inst) {
                unmount(row.inst);
                row.inst = null;
            }
        }
        rows.clear();
    });

    function checkIfAtBottom() {
        if (!chatBody || !chatBody.parentElement) return true;
        const sc = chatBody.parentElement;
        const lastEl = chatBody.firstElementChild;
        if (!lastEl) return true;
        const rect = lastEl.getBoundingClientRect();
        const scRect = sc.getBoundingClientRect();
        return rect.top <= scRect.bottom + 100;
    }

    function scrollLatestIntoChatScreen() {
        if (!chatBody) return;
        const element = chatBody.firstElementChild as HTMLElement | null;
        const chatScreen = chatBody.parentElement;
        if (!element || !chatScreen) return;
        const release = revealMessage(element);
        scrollWithinContainer(element, chatScreen, { block: 'start', behavior: 'instant' });
        requestAnimationFrame(() => requestAnimationFrame(release));
    }

    export const scrollToLatestMessage = () => {
        if (!chatBody) return;
        hasNewUnreadMessage = false;
        scrollLatestIntoChatScreen();
    };

    let previousLength = 0;
    let previousChatRoomId: string | null = null;

    $effect(() => {
        void $ReloadChatPointer; // Make $effect track ReloadChatPointer changes
        void revealTick; // Next batch of a staged fresh render
        ensureOffscreenSkipper();
        const wasAtBottom = checkIfAtBottom();
        updateChatBody();

        const currentChatRoomId = getCurrentChatRoomId();
        const isSameChat = currentChatRoomId === previousChatRoomId;

        // Only auto-scroll if it's the same chat and new messages were added
        if (isSameChat && messages.length > previousLength) {
            const lastMsg = messages[messages.length - 1];
            if (lastMsg && lastMsg.role === 'char' && DBState.db.autoScrollToNewMessage) {
                if (wasAtBottom || DBState.db.alwaysScrollToNewMessage) {
                    setTimeout(() => {
                        scrollLatestIntoChatScreen();
                    }, 700);
                } else {
                    hasNewUnreadMessage = true;
                }
            }
        }
        previousLength = messages.length;
        previousChatRoomId = currentChatRoomId;
    });

    // Dedicated lightweight effect for streaming chunks so growing text never
    // re-runs the full list reconciliation loop.
    $effect(() => {
        const room = currentCharacter.chats?.[currentCharacter.chatPage];
        if (!room?.isStreaming) return;
        const i = messages.length - 1;
        const msg = messages[i];
        if (msg?.role !== 'char') return;
        const text = msg.data;
        const row = rows.get(i);
        if (!row?.active || row.id !== msg.chatId || row.text === text) return;
        row.text = text;
        applyStreamingDisplay(row, {
            isOptimizedStreamingMessage: true,
            streamingOptimizationMode: row.mode,
            rawStreamingText: text,
        });
    });

</script>

<div class="flex flex-col-reverse" bind:this={chatBody}></div>
