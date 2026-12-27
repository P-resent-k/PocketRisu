// Deduplicate plugin menu entries when merging classic locations
// (chat + hamburger + settings) into a single chat-panel Plugins tab.
import type { MenuDef } from 'src/ts/stores.svelte'

function menuKey(m: MenuDef): string {
    const normalized = (m.name ?? '').trim().toLocaleLowerCase()
    return normalized ? `name:${normalized}` : `id:${m.id}`
}

export interface GroupedPluginMenus {
    /** Primary deduplicated list: chat actions, unique hamburger actions, and settings-only plugins. */
    primary: { item: MenuDef; kind: 'button' | 'setting' }[]
    /** Secondary list of settings screens whose plugin already appeared in `primary` as a button. */
    overlappingSettings: MenuDef[]
}

export function groupPluginMenus(
    chatMenus: readonly MenuDef[],
    hamburgerMenus: readonly MenuDef[],
    settingsMenus: readonly MenuDef[]
): GroupedPluginMenus {
    const seen = new Set<string>()
    const primary: { item: MenuDef; kind: 'button' | 'setting' }[] = []
    const overlappingSettings: MenuDef[] = []

    for (const item of [...chatMenus, ...hamburgerMenus]) {
        const key = menuKey(item)
        if (seen.has(key)) continue
        seen.add(key)
        primary.push({ item, kind: 'button' })
    }

    const seenSettings = new Set<string>()
    for (const item of settingsMenus) {
        const key = menuKey(item)
        if (seenSettings.has(key)) continue
        seenSettings.add(key)
        if (seen.has(key)) {
            overlappingSettings.push(item)
        } else {
            seen.add(key)
            primary.push({ item, kind: 'setting' })
        }
    }

    return { primary, overlappingSettings }
}
