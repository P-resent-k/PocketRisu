import fc from 'fast-check'
import { writable } from 'svelte/store'
import { beforeEach, expect, test, vi } from 'vitest'
import { DBState } from '../../stores.svelte'
import { getChatVar, getChatVarOf, getGlobalChatVar, setChatVar, setChatVarOf } from '../chatVar.svelte'
import { resetChatVariables } from './cbs/lib'

//#region module mocks

vi.mock(
  import('../../storage/database.svelte'),
  () =>
    ({
      appVer: '1234.5.67',
      getCurrentCharacter: () => ({}),
      getCurrentChat: () => ({}),
      getDatabase: () => ({}),
    } as typeof import('../../storage/database.svelte'))
)

vi.mock(import('../../globalApi.svelte'), () => ({
  aiWatermarkingLawApplies: () => false,
  getFileSrc: () => Promise.resolve(''),
}))

vi.mock(import('../../stores.svelte'), () => {
  return {
    DBState: {
      db: {
        characters: [
          {
            chatPage: 0,
            chats: [
              {
                scriptstate: {},
              },
            ],
            defaultVariables: '',
          },
        ],
        globalChatVariables: {},
        templateDefaultVariables: '',
      },
    },
    selIdState: {
      selId: 0,
    },
    selectedCharID: writable(0),
  } as typeof import('../../stores.svelte')
})

//#endregion

const anyValidDefaultVarKey = fc.string({ minLength: 1, unit: 'grapheme' }).filter((s) => !/[=\n]/.test(s))
const anyValidDefaultVarValue = fc
  .anything()
  .map(JSON.stringify)
  .filter((s) => s !== undefined && !/[=\n]/.test(s))

beforeEach(() => {
  vi.resetAllMocks()
  resetChatVariables()
})

test('can get a character default variable', () => {
  fc.assert(
    fc.property(anyValidDefaultVarKey, anyValidDefaultVarValue, (key, value) => {
      DBState.db.characters[0].defaultVariables = `${key}=${value}`
      expect(getChatVar(key)).toBe(value)
    })
  )
})

test('can get a template default variable', () => {
  fc.assert(
    fc.property(anyValidDefaultVarKey, anyValidDefaultVarValue, (key, value) => {
      DBState.db.templateDefaultVariables = `${key}=${value}`
      expect(getChatVar(key)).toBe(value)
    })
  )
})

test('can set and get a chat variable', () => {
  fc.assert(
    fc.property(
      fc.string({ unit: 'grapheme' }),
      fc
        .anything()
        .filter((v) => v !== undefined)
        .map(JSON.stringify),
      (key, value) => {
        setChatVar(key, value)
        expect(getChatVar(key)).toBe(value)
      }
    )
  )
})

test('can set a chat variable over its default value', () => {
  DBState.db.characters[0].defaultVariables = 'char=default'
  DBState.db.templateDefaultVariables = 'template=default'

  setChatVar('char', 'overridden')
  setChatVar('template', 'overridden')

  expect(getChatVar('char')).toBe('overridden')
  expect(getChatVar('template')).toBe('overridden')
})

test('can set and get a variable of a chat that is not open', () => {
  DBState.db.characters[0].defaultVariables = 'shared=open default'
  DBState.db.templateDefaultVariables = 'template=default'
  const other = { scriptstate: {} } as never

  expect(setChatVarOf(other, 'picked', 'A')).toBe(true)
  expect(setChatVarOf(other, 'picked', 'A')).toBe(false)

  expect(getChatVarOf(other, 'picked')).toBe('A')
  expect(getChatVar('picked')).toBe('null')
  expect(getChatVarOf(other, 'shared', 'shared=other default')).toBe('other default')
  expect(getChatVarOf(other, 'template')).toBe('default')
})

test('can get a global chat variable', () => {
  fc.assert(
    fc.property(
      fc.string({ unit: 'grapheme' }),
      fc
        .anything()
        .filter((v) => v !== undefined)
        .map(JSON.stringify),
      (key, value) => {
        DBState.db.globalChatVariables[`toggle_${key}`] = value

        expect(getGlobalChatVar(`toggle_${key}`)).toBe(value)
      }
    )
  )
})

test('returns "null" for undefined variables', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'grapheme' }), (key) => {
      expect(getChatVar(key)).toBe('null')
      expect(getGlobalChatVar(`toggle_${key}`)).toBe('null')
    })
  )
})

test('invalidates cached default variable maps on changes and preserves precedence and write-then-read', () => {
  DBState.db.characters[0].defaultVariables = 'hp=10\nhp=99\nshared=char'
  DBState.db.templateDefaultVariables = 'shared=template\ntpl=7'

  // First duplicate key wins and character defaults win over template defaults.
  expect(getChatVar('hp')).toBe('10')
  expect(getChatVar('shared')).toBe('char')
  expect(getChatVar('tpl')).toBe('7')

  // Updating either default string immediately reflects new values.
  DBState.db.characters[0].defaultVariables = 'hp=25\nmp=40'
  DBState.db.templateDefaultVariables = 'shared=template2\ntpl=8'
  expect(getChatVar('hp')).toBe('25')
  expect(getChatVar('mp')).toBe('40')
  expect(getChatVar('shared')).toBe('template2')
  expect(getChatVar('tpl')).toBe('8')

  // Write overrides default; unsetting falls back to the current default.
  setChatVar('hp', '50')
  expect(getChatVar('hp')).toBe('50')
  setChatVar('hp', undefined as unknown as string)
  expect(getChatVar('hp')).toBe('25')
})
