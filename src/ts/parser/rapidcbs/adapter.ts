// Adapted from SidePocket 1.4.9 rapidcbs-accel/client.js (GPL-3.0-or-later).
import type { Database } from '../../storage/database.svelte'
import type { ChatParserOptions } from '../parser.svelte'
import { setChatVarOf } from '../chatVar.svelte'

const heavy = /\{\{(?:#when|#each|#func|#if|call::|make[\s_-]*array|make[\s_-]*dict|array|dict|calc|\?\s|filter|range|split|join|spread|lore[\s_-]*book|world[\s_-]*info|asset[\s_-]*list|module[\s_-]*(?:asset[\s_-]*list|enabled)|char[\s_-]*display[\s_-]*asset|(?:user|char)?[\s_-]*(?:history|messages))/i

type Engine = typeof import('./engine')
let engine: Engine | undefined
let loading: Promise<void> | undefined
let busy = false
let failures = 0

// Keep the synchronous parser available during the first load. Repeated SDK
// failures recreate the WASM instance, so stop retrying until the next reload.
export function prepareRapidCbs(): Promise<void> {
    return loading ??= import('./engine').then(async mod => {
        await mod.initialize()
        engine = mod
    }).catch(() => {
        console.warn('RapidCBS: initialization failed; using the built-in parser.')
    })
}

// Only undefined requests the original parser. An empty result is valid CBS.
export function tryRapidCbs(text: string, opt: ChatParserOptions, db: Database): string | undefined {
    if (typeof text !== 'string' || opt.callStack || busy || opt.consistantChar ||
        opt.var != null || opt.functions?.size || (opt.db && opt.db !== db)) return

    if (!text.includes('{{') && !text.includes('{#') && !/<(?:user|char|bot)>/i.test(text)) return text
    if (text.length < 300 && !heavy.test(text)) return
    if (!engine) {
        void prepareRapidCbs()
        return
    }

    let result: ReturnType<Engine['render']>
    busy = true
    try {
        result = engine.render(text, opt, db)
        failures = 0
    } catch {
        if (++failures >= 3) {
            engine = undefined
            console.warn('RapidCBS: repeated render errors; using the built-in parser until reload.')
        }
        return
    } finally {
        busy = false
    }
    if (!result) return

    // Never retry a render once committing has started: addvar must run once.
    for (const [key, value] of result.writes) {
        setChatVarOf(result.chat, key, value)
    }
    return result.output
}
