import { get } from 'svelte/store'
import { DBState, selectedCharID } from '../stores.svelte'
import type { Chat } from '../storage/database.svelte'
import { parseKeyValue } from '../util'

export function getChatVar(key:string): string {
    const selectedChar = get(selectedCharID)
    const char = DBState.db.characters[selectedChar]
    if(!char){
        return 'null'
    }
    return getChatVarOf(char.chats[char.chatPage], key, char.defaultVariables)
}

const defaultVarMapCache = new Map<string, Map<string, string>>()
const DEFAULT_VAR_MAP_CACHE_MAX = 32

function getDefaultVarMap(raw?: string): Map<string, string> | null {
    if(!raw){
        return null
    }
    let map = defaultVarMapCache.get(raw)
    if(map){
        defaultVarMapCache.delete(raw)
        defaultVarMapCache.set(raw, map)
        return map
    }
    map = new Map<string, string>()
    for(const [k, v] of parseKeyValue(raw)){
        if(!map.has(k)){
            map.set(k, v)
        }
    }
    if(defaultVarMapCache.size >= DEFAULT_VAR_MAP_CACHE_MAX){
        const oldest = defaultVarMapCache.keys().next().value
        if(oldest !== undefined){
            defaultVarMapCache.delete(oldest)
        }
    }
    defaultVarMapCache.set(raw, map)
    return map
}

export function getDefaultChatVar(key:string, defaultVariables?:string): string {
    return (
        getDefaultVarMap(defaultVariables)?.get(key)
        ?? getDefaultVarMap(DBState.db.templateDefaultVariables)?.get(key)
        ?? 'null'
    )
}

/** getChatVar for a given chat instead of the open one. */
export function getChatVarOf(chat:Chat, key:string, defaultVariables?:string): string {
    chat.scriptstate ??= {}
    const state = (chat.scriptstate['$' + key])
    if(state === undefined || state === null){
        return getDefaultChatVar(key, defaultVariables)
    }
    return state.toString()
}

export function setChatVar(key:string, value:string): boolean {
    const selectedChar = get(selectedCharID)
    return setChatVarOf(DBState.db.characters[selectedChar].chats[DBState.db.characters[selectedChar].chatPage], key, value)
}

/** setChatVar for a given chat instead of the open one. */
export function setChatVarOf(chat:Chat, key:string, value:string): boolean {
    chat.scriptstate ??= {}

    const stateKey = '$' + key
    if(chat.scriptstate[stateKey] === value){
        return false
    }

    chat.scriptstate[stateKey] = value
    return true
}

export function getGlobalChatVar(key:string): string {
    return DBState.db.globalChatVariables[key] ?? 'null'
}
