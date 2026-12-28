import { expect, test, vi } from 'vitest'
import { flushSync, mount, tick, unmount } from 'svelte'

const { mountedRowLog } = vi.hoisted(() => ({
    mountedRowLog: [] as { idx: number; unmounted: boolean; streamingUpdates: any[]; rerollUpdates: any[] }[],
}))

const sharedSignal = $state({ count: 0 })

// Minimal mock for Chat.svelte when testing Chats.svelte's imperative mount lifecycle:
// reads a shared reactive signal (like Chat.svelte reading DBState/stores) AND
// maintains local $state (editMode, translated) toggled by buttons.
vi.mock('./Chat.svelte', () => {
    return {
        default: function MockChat(anchor: Node, props: any) {
            const record = {
                idx: props.idx,
                unmounted: false,
                streamingUpdates: [] as any[],
                rerollUpdates: [] as any[],
            }
            mountedRowLog.push(record)

            let editMode = $state(false)
            let translated = $state(false)

            const rootEl = document.createElement('div')
            rootEl.className = 'risu-chat'
            rootEl.dataset.chatIndex = String(props.idx)

            const editBtn = document.createElement('button')
            editBtn.className = 'button-icon-edit'
            editBtn.addEventListener('click', () => {
                editMode = !editMode
            })

            const transBtn = document.createElement('button')
            transBtn.className = 'button-icon-translate'
            transBtn.addEventListener('click', () => {
                translated = !translated
            })

            const stateEl = document.createElement('span')
            stateEl.className = 'mock-state'

            rootEl.append(editBtn, transBtn, stateEl)
            anchor.parentNode?.insertBefore(rootEl, anchor)

            $effect.pre(() => {
                rootEl.dataset.shared = String(sharedSignal.count)
            })
            $effect.pre(() => {
                stateEl.textContent = `${editMode ? 'editing' : 'view'}|${translated ? 'tr' : 'orig'}`
            })
            $effect(() => {
                return () => {
                    record.unmounted = true
                    rootEl.remove()
                }
            })

            return {
                updateStreamingDisplay(s: any) {
                    record.streamingUpdates.push(s)
                },
                updateRerollTarget(s: any) {
                    record.rerollUpdates.push(s)
                },
            }
        },
    }
})

vi.mock('src/ts/characters', () => ({
    getCharImage: () => '',
}))

vi.mock('src/ts/stores.svelte', async () => {
    const { writable } = await import('svelte/store')
    return {
        DBState: {
            db: {
                characters: [{
                    name: 'Char',
                    image: '',
                    chatPage: 0,
                    chats: [{ id: 'room-1', message: [], isStreaming: false }],
                }],
                streamingDisplayOptimizationMode: 'balanced',
                autoScrollToNewMessage: false,
                alwaysScrollToNewMessage: false,
            },
        },
        selectedCharID: writable(0),
        ReloadChatPointer: writable<Record<number, number>>({}),
        createSimpleCharacter: (c: any) => c,
    }
})

vi.mock('src/ts/globalApi.svelte', () => ({
    chatFoldedStateMessageIndex: { index: -1 },
}))

vi.mock('src/ts/gui/offscreenMessages', () => ({
    createOffscreenSkipper: () => ({
        observe: vi.fn(),
        unobserve: vi.fn(),
        setNewest: vi.fn(),
        hold: () => () => {},
        heightOf: () => undefined,
        destroy: vi.fn(),
    }),
    revealMessage: () => () => {},
}))

import Chats from './Chats.svelte'

test('microtask-detached root avoids Svelte 5 orphan-dirty zombie root bug', async () => {
    const parentTrigger = $state({ v: 0 })
    const childSignal = $state({ v: 0 })
    const local = $state({ editMode: false })

    const target = document.createElement('div')
    document.body.appendChild(target)

    let childCleanup: (() => void) | null = null
    let mounted = false
    const stopParent = $effect.root(() => {
        // Earlier $effect mutates signal read by child in same flush as parent $effect
        $effect(() => {
            if (parentTrigger.v > 0) {
                childSignal.v = parentTrigger.v
            }
        })

        $effect(() => {
            void parentTrigger.v
            if (!mounted) {
                mounted = true
                queueMicrotask(() => {
                    childCleanup = $effect.root(() => {
                        $effect.pre(() => {
                            target.dataset.shared = String(childSignal.v)
                        })
                        $effect.pre(() => {
                            target.textContent = local.editMode ? 'editing' : 'view'
                        })
                    })
                })
            }
        })
    })

    try {
        await tick()
        await Promise.resolve()
        await tick()
        expect(target.textContent).toBe('view')

        flushSync(() => {
            parentTrigger.v = 1
        })
        await tick()

        flushSync(() => {
            local.editMode = true
        })
        await tick()
        expect(target.dataset.shared).toBe('1')
        expect(target.textContent).toBe('editing')
    } finally {
        childCleanup?.()
        stopParent()
        target.remove()
    }
})

test('Chats.svelte reused rows stay reactive for edit/translate after concurrent $effect re-runs', async () => {
    mountedRowLog.length = 0
    sharedSignal.count = 0

    const state = $state({
        messages: [
            { role: 'char', data: 'first reply', chatId: 'm0' },
            { role: 'user', data: 'second msg', chatId: 'm1' },
        ] as any[],
        loadPages: 8,
    })

    const currentCharacter: any = {
        name: 'Alice',
        image: '',
        chatPage: 0,
        chats: [{ id: 'room-1', message: state.messages, isStreaming: false }],
    }

    const host = document.createElement('div')
    document.body.appendChild(host)

    let chatsInst: any = null
    // Sibling $effect registered BEFORE Chats mounts, mutating a signal read by Chat rows
    // in the same flush when messages.length changes (exact trigger of the zombie bug).
    const stopSibling = $effect.root(() => {
        $effect(() => {
            if (state.messages.length > 2) {
                sharedSignal.count = state.messages.length
            }
        })
    })

    chatsInst = mount(Chats, {
        target: host,
        props: {
            get messages() { return state.messages },
            currentCharacter,
            onReroll: () => {},
            unReroll: () => {},
            currentUsername: 'User',
            userIcon: '',
            get loadPages() { return state.loadPages },
        },
    })

    try {
        await tick()
        await Promise.resolve()
        await tick()

        const row0 = host.querySelector('.risu-chat[data-chat-index="0"]') as HTMLElement
        expect(row0).not.toBeNull()
        expect(row0.querySelector('.mock-state')?.textContent).toBe('view|orig')

        // Append a new message -> triggers sibling $effect (dirties row0) AND Chats $effect (reuses row0)
        flushSync(() => {
            state.messages.push({ role: 'char', data: 'third reply', chatId: 'm2' })
        })
        await tick()
        await Promise.resolve()
        await tick()

        // Tap edit and translate on reused row 0 -> MUST still update DOM!
        ;(row0.querySelector('.button-icon-edit') as HTMLButtonElement).click()
        await tick()
        expect(row0.querySelector('.mock-state')?.textContent).toBe('editing|orig')

        ;(row0.querySelector('.button-icon-translate') as HTMLButtonElement).click()
        await tick()
        expect(row0.querySelector('.mock-state')?.textContent).toBe('editing|tr')
        expect(row0.dataset.shared).toBe('3')
    } finally {
        stopSibling()
        await unmount(chatsInst)
        host.remove()
    }
})

test('Chats.svelte skips superseded pending mounts and cleans up cleanly on immediate destroy', async () => {
    mountedRowLog.length = 0

    const state = $state({
        messages: [{ role: 'char', data: 'hello', chatId: 'm0', disabled: false }] as any[],
    })
    const currentCharacter: any = {
        name: 'Alice',
        image: '',
        chatPage: 0,
        chats: [{ id: 'room-1', message: state.messages, isStreaming: false }],
    }

    const host = document.createElement('div')
    document.body.appendChild(host)

    const chatsInst = mount(Chats, {
        target: host,
        props: {
            get messages() { return state.messages },
            currentCharacter,
            onReroll: () => {},
            unReroll: () => {},
            currentUsername: 'User',
            userIcon: '',
            loadPages: 8,
        },
    })

    // Immediately replace row before microtask runs, then unmount before microtask runs
    flushSync(() => {
        state.messages[0].disabled = true
    })
    await unmount(chatsInst)
    await Promise.resolve()
    await tick()

    expect(mountedRowLog.length).toBe(0)
    host.remove()
})
