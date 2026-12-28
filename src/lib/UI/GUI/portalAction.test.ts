import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { portalToBody } from './portalAction'

test('portalToBody moves modal element directly under document.body and cleans up on destroy', () => {
    const host = document.createElement('aside')
    const modal = document.createElement('div')
    host.appendChild(modal)
    document.body.appendChild(host)

    const action = portalToBody(modal)
    expect(modal.parentNode).toBe(document.body)

    action.destroy()
    expect(modal.isConnected).toBe(false)
    host.remove()
})

test('NewUI docked inspector does not isolate itself behind .nu-main stacking context', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/lib/NewUI/newui.css'), 'utf8')
    const match = css.match(/\.nu-root \.nu-inspector\s*\{([^}]*)\}/)
    expect(match).not.toBeNull()
    const body = match![1]
    expect(body).not.toMatch(/isolation\s*:\s*isolate/)
    expect(body).not.toMatch(/z-index\s*:\s*0/)
})
