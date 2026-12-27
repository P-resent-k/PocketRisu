import { describe, expect, it } from 'vitest'
import type { MenuDef } from 'src/ts/stores.svelte'
import { groupPluginMenus } from './pluginMenus'

const m = (id: string, name: string): MenuDef => ({
    id,
    name,
    icon: '',
    iconType: 'none',
    callback: () => {},
})

describe('groupPluginMenus', () => {
    it('deduplicates plugins registered in both chat and hamburger menus', () => {
        const chat = [m('c1', 'Vertex Credit'), m('c2', 'RisuTrans')]
        const hamburger = [m('h1', 'Vertex Credit'), m('h2', 'WygLore Leaf')]
        const settings = [m('s1', 'Vertex Credit'), m('s2', '한국어 원고 교정기')]

        const { primary, overlappingSettings } = groupPluginMenus(chat, hamburger, settings)

        expect(primary.map((p) => [p.item.id, p.item.name, p.kind])).toEqual([
            ['c1', 'Vertex Credit', 'button'],
            ['c2', 'RisuTrans', 'button'],
            ['h2', 'WygLore Leaf', 'button'],
            ['s2', '한국어 원고 교정기', 'setting'],
        ])
        expect(overlappingSettings.map((s) => s.name)).toEqual(['Vertex Credit'])
    })

    it('matches names case- and whitespace-insensitively', () => {
        const chat = [m('c1', 'Vertex Credit ')]
        const hamburger = [m('h1', ' vertex credit')]
        const { primary } = groupPluginMenus(chat, hamburger, [])
        expect(primary).toHaveLength(1)
        expect(primary[0].item.id).toBe('c1')
    })
})
