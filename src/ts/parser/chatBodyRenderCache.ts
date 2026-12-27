import { WeightedCache } from '../weightedCache'

export interface CachedChatBodyEntry {
    rawHtml: string
    trimmedHtml: string
    translated: boolean
}

const MAX_CACHE_BYTES = 16 * 1024 * 1024 // 16 MiB
const MAX_CACHE_ENTRIES = 400
const MAX_SINGLE_ENTRY_CHARS = 512 * 1024 // Skip huge >512K char messages

const renderCache = new WeightedCache<CachedChatBodyEntry>(
    MAX_CACHE_BYTES,
    MAX_CACHE_ENTRIES,
    (entry) => (entry.rawHtml.length + entry.trimmedHtml.length) * 2 + 32,
)

let cacheEpoch = 0

export function getChatBodyRenderCacheEpoch(): number {
    return cacheEpoch
}

export function clearChatBodyRenderCache(): void {
    cacheEpoch++
    renderCache.clear()
}

export function peekChatBodyRenderCache(key: string): CachedChatBodyEntry | undefined {
    if (!key) return undefined
    return renderCache.get(key)
}

export function storeChatBodyRenderCache(key: string, entry: CachedChatBodyEntry): void {
    if (!key) return
    if (entry.rawHtml.length > MAX_SINGLE_ENTRY_CHARS || entry.trimmedHtml.length > MAX_SINGLE_ENTRY_CHARS) {
        return
    }
    renderCache.set(key, entry)
}

export function _chatBodyRenderCacheSizeForTest(): number {
    return renderCache.size
}
