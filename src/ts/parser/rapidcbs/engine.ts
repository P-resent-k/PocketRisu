// PocketRisu host adapted from SidePocket 1.4.9 rapidcbs-accel 0.2.0
// (GPL-3.0-or-later). Use the upstream SDK instead of patching a minified bundle.
import { initPanpkaRcbs, rcbsChatParser, type RCBSArgs, type RCBSHost } from '@panpka/rapidcbs'
import wasmUrl from '@panpka/rapidcbs/rcbs.wasm?url'
import { get } from 'svelte/store'
import { appVer, type character, type Chat, type Database } from '../../storage/database.svelte'
import { CurrentTriggerIdStore, selectedCharID } from '../../stores.svelte'
import { getModules, getModuleLorebooks } from '../../process/modules'
import { getCachedFullAssetManifest } from '../../storage/assetManifestCache'
import { getModelInfo } from '../../model/modellist'
import { LLMFlags, LLMFormat } from '../../model/types'
import { isNodeServer } from '../../platform'
import { getPersonaPrompt, getUserName, parseKeyValue } from '../../util'
import type { ChatParserOptions } from '../parser.svelte'

interface Context extends RCBSArgs {
    db: Database
    selected: character
    target: character
    chat: Chat
    opt: ChatParserOptions
    writes: Map<string, string | undefined>
    defaults?: Map<string, string>
    modules?: ReturnType<typeof getModules>
    lore?: ReturnType<typeof getModuleLorebooks>
    model?: ReturnType<typeof getModelInfo>
    displays?: string[]
}

function model(c: Context) {
    return c.model ??= getModelInfo(c.db.aiModel)
}

function findModule(c: Context, name: string | undefined) {
    return (c.modules ??= getModules()).find(m => m.namespace === name)
}

function moduleAssets(c: Context, name: string | undefined) {
    const mod = findModule(c, name)
    return mod?.assets ?? getCachedFullAssetManifest(mod?.assetManifest?.id)
}

function assets(char: character) {
    return char.additionalAssets ?? getCachedFullAssetManifest(char.additionalAssetManifest?.id)
}

// Read history and lorebook items on demand rather than serializing whole chats.
function list(key: Parameters<RCBSHost<Context>['getListLen']>[0], c: Context) {
    const char = c.selected
    switch (key) {
        case 'messages':
        case 'messageTexts':
        case 'messageRoles': return c.chat.message
        case 'emotions': return char.emotionImages
        case 'assets': return assets(char)
        case 'displays':
            return c.displays ??= char.prebuiltAssetCommand
                ? (assets(char) ?? []).filter(a => !char.prebuiltAssetExclude?.includes(a[1])).map(a => a[0])
                : []
        case 'charLorebooks': return c.target.globalLore ?? []
        case 'chatLorebooks': return c.chat.localLore ?? []
        case 'moduleLorebooks': return c.lore ??= getModuleLorebooks()
    }
}

const host: RCBSHost<Context> = {
    getText(key, c) {
        const { db, selected, target, chat, opt } = c
        switch (key) {
            case 'userName': return getUserName()
            case 'persona': return getPersonaPrompt()
            case 'charName': return selected.nickname || selected.name
            case 'charId': return selected.chaId
            case 'personality': return target.personality
            case 'description': return target.desc
            case 'scenario': return target.scenario
            case 'exampleMsg': return target.exampleMessage
            case 'chatId': return chat.id
            case 'authorNote': return chat.note || db.promptTemplate?.find(p => p.type === 'authornote')?.defaultText || ''
            case 'currentRole': return opt.cbsConditions?.chatRole
            case 'defaultRole': return opt.role
            case 'greeting': return (chat.fmIndex ?? -1) === -1 ? selected.firstMessage : selected.alternateGreetings?.[chat.fmIndex]
            case 'greetingIndex': return chat.fmIndex?.toString()
            case 'mainPrompt': return db.mainPrompt
            case 'jailbreak': return db.jailbreak
            case 'globalNote': return db.globalNote
            case 'triggerId': return get(CurrentTriggerIdStore) ?? undefined
            case 'version': return appVer
            case 'platform': return isNodeServer ? 'node' : 'web'
            case 'hostLanguage': return db.language
            case 'browserLanguage': return navigator.language
            case 'screenWidth': return String(window.innerWidth)
            case 'screenHeight': return String(window.innerHeight)
            case 'maxContext': return String(db.maxContext)
            case 'modelFullName': return model(c).name ?? model(c).id
            case 'modelShortName': return model(c).shortName ?? model(c).name ?? model(c).id
            case 'modelInternalId': return model(c).internalID ?? model(c).id
            case 'mainModel': return db.aiModel
            case 'auxModel': return db.subModel
            case 'modelFormat': return String(model(c).format)
            case 'modelProvider': return String(model(c).provider)
            case 'modelTokenizer': return String(model(c).tokenizer)
        }
    },
    getBool(key, c) {
        switch (key) {
            // PocketRisu discards legacy groups during database migration.
            case 'isGroup':
            case 'isCharGroup': return false
            case 'isGreeting': return !!c.opt.cbsConditions?.firstmsg
            case 'jailbreakOn': return !!c.db.jailbreakToggle
            case 'canPrefill': {
                const info = model(c)
                return info.format === LLMFormat.Anthropic || info.format === LLMFormat.AnthropicLegacy
                    ? info.flags.includes(LLMFlags.hasPrefill)
                    : c.db.aiModel.startsWith('claude')
            }
        }
    },
    getListLen: (key, c) => list(key, c)?.length,
    getListItem(key, i, c) {
        switch (key) {
            case 'messageTexts': return c.chat.message[i]?.data
            case 'messageRoles': return c.chat.message[i]?.role
            case 'assets': return assets(c.selected)?.[i]?.[0]
            case 'emotions': return c.selected.emotionImages?.[i]?.[0]
            case 'displays': return c.displays?.[i]
            default: return JSON.stringify(list(key, c)?.[i])
        }
    },
    getChatVar(key, c) {
        const value = c.writes.has(key) ? c.writes.get(key) : c.chat.scriptstate?.['$' + key]
        if (value != null) return String(value)
        if (!c.defaults) {
            // Match getChatVarOf: first character default wins, then template defaults.
            const pairs = parseKeyValue(c.selected.defaultVariables).concat(parseKeyValue(c.db.templateDefaultVariables))
            c.defaults = new Map(pairs.reverse())
        }
        return c.defaults.get(key)
    },
    setChatVar(key, value, c) {
        c.writes.set(key, value)
    },
    getGlobalVar: (key, c) => c.db.globalChatVariables?.[key],
    getCurrIndex: c => c.opt.chatID >= 0 ? c.opt.chatID : undefined,
    getLastMsg(role, end, c) {
        for (let i = Math.min(end, c.chat.message.length) - 1; i >= 0; i--) {
            if (c.chat.message[i].role === role) return i
        }
    },
    getMsgTime(cIndex, c) {
        const msg = c.chat.message[cIndex]
        return msg ? msg.time ?? null : undefined
    },
    isModuleEnabled: (name, c) => !!findModule(c, name),
    getModuleAssetLen: (name, c) => moduleAssets(c, name)?.length,
    getModuleAsset: (name, i, c) => moduleAssets(c, name)?.[i]?.[0],
}

export function initialize() {
    return initPanpkaRcbs(wasmUrl, host)
}

export function render(text: string, opt: ChatParserOptions, db: Database) {
    const selected = db.characters[get(selectedCharID)]
    const chat = selected?.chats?.[selected.chatPage]
    if (!chat?.message) return
    const target = typeof opt.chara === 'object' && opt.chara ? opt.chara : selected
    const writes = new Map<string, string | undefined>()
    const output = rcbsChatParser<Context>(text, {
        db, selected, target, chat, opt, writes,
        compat: 'compat',
        runVar: opt.runVar, rmVar: opt.rmVar,
        tokenizeAccurate: opt.tokenizeAccurate, visualize: opt.visualize,
        budget: { depth: 512, alloc: 16 * 1024 * 1024 },
    })
    return { output, writes, chat }
}
