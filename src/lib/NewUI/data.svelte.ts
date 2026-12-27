// Read-only derivations over DBState and thin wrappers around existing
// PocketRisu actions for the responsive shell.

import { get } from 'svelte/store'
import { v4 } from 'uuid'
import { DBState, ReloadGUIPointer, selectedCharID } from 'src/ts/stores.svelte'
import { newChatModelDefaults, type folder } from 'src/ts/storage/database.svelte'
import { changeChatTo, requestImmediateSave } from 'src/ts/globalApi.svelte'
import { getCharacterIndexObject } from 'src/ts/util'
import { getModelInfo } from 'src/ts/model/modellist'
import { LEGACY_SLOT } from 'src/ts/preset/types'
import { nuState, writePref } from './nav.svelte'

export type CharEntry = {
    type: 'char'
    index: number
    chaId: string
    name: string
    image: string
    last: number
}

export type ArchivedEntry = {
    type: 'archived'
    chaId: string
    name: string
    image: string
}

export type FolderEntry = {
    type: 'folder'
    id: string
    name: string
    color: string
    items: (CharEntry | ArchivedEntry)[]
}

export type ListEntry = CharEntry | ArchivedEntry | FolderEntry

/** Characters in user's characterOrder, folders and archived stubs included. */
export function buildCharacterTree(): ListEntry[] {
    const db = DBState.db
    const idObject = getCharacterIndexObject()
    const hidden = new Set(db.nodeOnlyHiddenCharacterIds ?? [])
    const archivedById = new Map<string, ArchivedEntry>()
    if (!db.nodeOnlyHideArchivedCharacters) {
        for (const stub of db.nodeOnlyArchivedCharacters ?? []) {
            if (stub?.chaId && !stub.trashedAt) {
                archivedById.set(stub.chaId, {
                    type: 'archived',
                    chaId: stub.chaId,
                    name: stub.name ?? '',
                    image: stub.image ?? '',
                })
            }
        }
    }

    const resolve = (id: string): CharEntry | ArchivedEntry | null => {
        if (id === '§playground' || id === '§temp' || hidden.has(id)) return null
        const index = idObject[id] ?? -1
        if (index !== -1) {
            const c = db.characters[index]
            if (!c || c.trashTime) return null
            return {
                type: 'char',
                index,
                chaId: c.chaId,
                name: c.name,
                image: c.image ?? '',
                last: c.lastInteraction ?? 0,
            }
        }
        return archivedById.get(id) ?? null
    }

    const out: ListEntry[] = []
    for (const item of db.characterOrder ?? []) {
        if (typeof item === 'string') {
            const e = resolve(item)
            if (e) out.push(e)
        } else if (item) {
            const f = item as folder
            const items: (CharEntry | ArchivedEntry)[] = []
            for (const id of f.data ?? []) {
                const e = resolve(id)
                if (e) items.push(e)
            }
            out.push({
                type: 'folder',
                id: f.id,
                name: f.name,
                color: f.color ?? '',
                items,
            })
        }
    }
    return out
}

/** Characters talked to most recently. */
export function recentCharacters(limit = 9): CharEntry[] {
    const chars = DBState.db.characters ?? []
    const hidden = new Set(DBState.db.nodeOnlyHiddenCharacterIds ?? [])
    return chars
        .map((c, index) => ({
            type: 'char' as const,
            index,
            chaId: c.chaId,
            name: c.name,
            image: c.image ?? '',
            last: c.lastInteraction ?? 0,
            trash: c.trashTime,
        }))
        .filter((c) => c.last > 0 && !c.trash && c.chaId !== '§playground' && c.chaId !== '§temp' && !hidden.has(c.chaId))
        .sort((a, b) => b.last - a.last)
        .slice(0, limit)
        .map(({ trash: _trash, ...rest }) => rest)
}

export function currentCharacter() {
    const id = get(selectedCharID)
    return id >= 0 ? DBState.db.characters?.[id] : undefined
}

/** Create a new empty chat at the top of the current character's chat list. */
export function createNewChat(onCreated?: () => void) {
    const chara = currentCharacter()
    if (!chara) return
    const len = chara.chats.length
    const chats = chara.chats
    chats.unshift({
        message: [],
        note: '',
        name: `New Chat ${len + 1}`,
        localLore: [],
        fmIndex: -1,
        id: v4(),
        ...newChatModelDefaults(),
    })
    chara.chats = chats
    changeChatTo(0)
    void requestImmediateSave()
    ReloadGUIPointer.update((n) => n + 1)
    onCreated?.()
}

/** Active model label for the currently open chat (model preset binding or legacy). */
export function activeChatModelName(): string {
    const db = DBState.db
    const chara = currentCharacter()
    const chat = chara?.chats?.[chara.chatPage]
    const lock = db.nodeOnlyModelModeLock ?? 'none'
    const usesPreset = lock === 'preset' ? true : lock === 'legacy' ? false : (chat?.useModelPreset ?? false)
    const mainId = usesPreset ? chat?.modelBinding?.main : ''
    if (mainId && mainId !== LEGACY_SLOT) {
        const preset = db.modelPresets?.find((p) => p.id === mainId)
        if (preset?.name) return preset.name
    }
    const info = getModelInfo(db.aiModel)
    return info?.shortName || info?.name || db.aiModel || ''
}

/** Active prompt preset name for the currently open chat. */
export function chatPromptName(): string {
    const chara = currentCharacter()
    const chat = chara?.chats?.[chara.chatPage]
    const db = DBState.db
    const boundId = (chat as { bindedBotPreset?: string } | undefined)?.bindedBotPreset
    const bound = boundId ? db.botPresets?.find((p) => (p as { id?: string }).id === boundId) : undefined
    return (bound ?? db.botPresets?.[db.botPresetsId])?.name ?? ''
}

/** Active persona name for the currently open chat. */
export function chatPersonaName(): string {
    const chara = currentCharacter()
    const chat = chara?.chats?.[chara.chatPage]
    const db = DBState.db
    const bound = chat?.bindedPersona ? db.personas?.find((p) => p.id === chat.bindedPersona) : undefined
    return (bound ?? db.personas?.[db.selectedPersona])?.name ?? db.username ?? ''
}

/** Case- and space-insensitive substring match for search inputs. */
export function matches(text: string, query: string): boolean {
    if (!query) return true
    const norm = (s: string) => s.toLocaleLowerCase().replace(/\s+/g, '')
    return norm(text ?? '').includes(norm(query))
}

/** Open a character and focus the character editor tab in the chat panel. */
export function openCharacterEditor(index: number, change: (i: number) => void) {
    if (get(selectedCharID) !== index) change(index)
    setTimeout(() => {
        nuState.inspectorTab = 'character'
        writePref('inspectorTab', 'character')
        nuState.inspectorRequest++
    }, 0)
}
