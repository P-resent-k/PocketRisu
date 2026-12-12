import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.mock('../alert', () => ({ alertError: vi.fn(), notifyError: vi.fn() }))
vi.mock('../globalApi.svelte', () => ({ fetchNative: vi.fn(), globalFetch: vi.fn(), readImage: vi.fn() }))
vi.mock('../storage/database.svelte', () => ({ getDatabase: vi.fn() }))
vi.mock('../stores.svelte', () => ({ CharEmotion: { set: vi.fn() } }))
vi.mock('./processzip', () => ({ processZip: vi.fn() }))
vi.mock('./request/request', () => ({ requestChatData: vi.fn() }))
vi.mock('../requestLog', () => ({ recordRequestLog: vi.fn() }))
vi.mock('lodash/random', () => ({ default: vi.fn(() => 12345) }))

import { applyImageOrientation, generateAIImage, type ImageGenerationOptions } from './stableDiff'
import { getDatabase } from '../storage/database.svelte'
import { globalFetch } from '../globalApi.svelte'
import { processZip } from './processzip'
import { notifyError } from '../alert'
import random from 'lodash/random'

describe('applyImageOrientation', () => {
  test('keeps configured dimensions without an orientation', () => {
    expect(applyImageOrientation(1024, 640)).toEqual({ height: 640, width: 1024 })
  })

  test('places the longer edge on the width for landscape', () => {
    expect(applyImageOrientation(640, 1024, 'landscape')).toEqual({ height: 640, width: 1024 })
  })

  test('places the longer edge on the height for portrait', () => {
    expect(applyImageOrientation(1024, 640, 'portrait')).toEqual({ height: 1024, width: 640 })
  })
})

describe('NovelAI request-local parameters', () => {
  const defaults = {
    width: 832, height: 1216, steps: 18, scale: 6, cfg_rescale: 0.01,
    sampler: 'k_euler_ancestral', noise_schedule: 'karras',
    reference_mode: '', legacy_uc: false, variety_plus: false,
  }
  let db: ReturnType<typeof getDatabase>

  beforeEach(() => {
    vi.clearAllMocks()
    db = {
      sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-5-full',
      NAIImgUrl: 'https://example.invalid/generate-image', NAIApiKey: 'test-key',
      NAIImgConfig: { ...defaults },
    } as never
    vi.mocked(getDatabase).mockReturnValue(db)
    vi.mocked(globalFetch).mockResolvedValue({ ok: true, data: new Uint8Array() } as never)
    vi.mocked(processZip).mockResolvedValue('data:image/png;base64,test')
  })

  function requestParameters(call = 0) {
    return (vi.mocked(globalFetch).mock.calls[call][1].body as any).parameters
  }

  test('keeps saved defaults, randomized seeds, and existing prompt structure when omitted', async () => {
    const result = await generateAIImage('scene', {} as never, 'negative', 'inlay')

    expect(result).toBe('data:image/png;base64,test')
    expect(requestParameters()).toMatchObject({
      width: 832, height: 1216, steps: 18, scale: 6, cfg_rescale: 0.01,
      sampler: 'k_euler_ancestral', noise_schedule: 'karras', uncond_scale: 1,
      seed: 12345, extra_noise_seed: 12345,
      v4_prompt: { caption: { base_caption: 'scene', char_captions: [] } },
    })
    expect(random).toHaveBeenCalledTimes(2)
  })

  test('sends overrides and zeroes without changing saved settings or subsequent requests', async () => {
    const snapshot = structuredClone(db)
    const nai = Object.freeze({
      steps: 20, scale: 7, cfg_rescale: 0, width: 1024, height: 768,
      sampler: 'k_euler', noise_schedule: 'native', seed: 0, extra_noise_seed: 0,
      uncond_scale: 0,
    })
    const options = Object.freeze({ nai })
    await generateAIImage('scene', {} as never, '', 'inlay', options)

    expect(requestParameters()).toMatchObject(nai)
    expect(random).not.toHaveBeenCalled()
    expect(db).toEqual(snapshot)

    await generateAIImage('next scene', {} as never, '', 'inlay')
    expect(requestParameters(1)).toMatchObject({ steps: 18, scale: 6, width: 832, height: 1216, seed: 12345 })
    expect(db).toEqual(snapshot)
  })

  test('inherits missing fields and applies orientation after resolution overrides', async () => {
    await generateAIImage('scene', {} as never, '', 'inlay', {
      orientation: 'landscape', nai: { steps: 24, width: 1024 },
    })
    expect(requestParameters()).toMatchObject({
      steps: 24, scale: 6, cfg_rescale: 0.01, width: 1216, height: 1024,
      sampler: 'k_euler_ancestral', noise_schedule: 'karras',
    })
  })

  test('selects a request-local model, preserving defaults and subsequent requests', async () => {
    db.NAIImgModel = 'nai-diffusion-3'
    db.NAIImgConfig.sm = true
    db.NAIImgConfig.sm_dyn = true
    db.NAIImgConfig.decrisp = true
    const snapshot = structuredClone(db)
    const options = Object.freeze({ nai: Object.freeze({ model: 'nai-diffusion-5-full', steps: 20 }) })
    const prompt = 'scene' + ' | character'.repeat(7)
    await generateAIImage(prompt, {} as never, '', 'inlay', options)
    const body = vi.mocked(globalFetch).mock.calls[0][1].body as any
    expect(body.model).toBe('nai-diffusion-5-full')
    expect(body.parameters).not.toHaveProperty('model')
    expect(body.parameters).not.toHaveProperty('model_name')
    expect(body.parameters).not.toHaveProperty('model_hash')
    expect(body.parameters.v4_prompt.caption.char_captions).toHaveLength(7)
    expect(body.parameters.dynamic_thresholding).toBe(false)
    expect(body.parameters.sm).toBeUndefined()
    expect(body.parameters.sm_dyn).toBeUndefined()
    expect(db).toEqual(snapshot)

    await generateAIImage(prompt, {} as never, '', 'inlay')
    const next = vi.mocked(globalFetch).mock.calls[1][1].body as any
    expect(next.model).toBe('nai-diffusion-3')
    expect(next.input).toBe(prompt)
    expect(next.parameters).toMatchObject({ steps: 18, sm: true, sm_dyn: true, dynamic_thresholding: true })
    expect(db).toEqual(snapshot)
  })

  test('uses explicit V4 coordinates and the request model without splitting the base prompt', async () => {
    await generateAIImage('scene | detail', {} as never, 'blur', 'inlay', {
      nai: { model: 'nai-diffusion-4-5-full', seed: 0 },
      characters: [{ prompt: '(smile)', negative: 'frown', x: 0.3, y: 0.7 }],
    })
    expect(requestParameters()).toMatchObject({
      seed: 0, use_coords: true,
      characterPrompts: [{ prompt: '{smile}', uc: 'frown', center: { x: 0.3, y: 0.7 } }],
      v4_prompt: { use_coords: true, caption: {
        base_caption: 'scene | detail', char_captions: [{ char_caption: '{smile}' }],
      } },
      v4_negative_prompt: { caption: { char_captions: [{ char_caption: 'frown' }] } },
    })
  })

  test('keeps pipe captions for an empty list or an effective V5 model', async () => {
    db.NAIImgModel = 'nai-diffusion-4-full'
    await generateAIImage('scene | A', {} as never, '', 'inlay', { characters: [] })
    await generateAIImage('scene | A', {} as never, '', 'inlay', {
      nai: { model: 'nai-diffusion-5-full' }, characters: [{ prompt: 'B', x: 0.4 }],
    })
    for (const i of [0, 1]) {
      expect(requestParameters(i).use_coords).toBe(false)
      expect(requestParameters(i).characterPrompts).toBeUndefined()
      expect(requestParameters(i).v4_prompt.caption.char_captions[0].char_caption).toBe('A')
    }
  })

  test('enforces the overridden model character limit before sending', async () => {
    const result = await generateAIImage('scene' + ' | character'.repeat(7), {} as never, '', 'inlay', {
      nai: { model: 'nai-diffusion-4-5-full' },
    })
    expect(result).toBe(false)
    expect(globalFetch).not.toHaveBeenCalled()
    expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('6'))
  })

  test('resolves Variety+ and Vibe encodings from the request model', async () => {
    db.NAIImgConfig.variety_plus = true
    db.NAIImgConfig.reference_mode = 'vibe'
    db.NAIImgConfig.vibe_data = { encodings: {
      'v4-5full': { example: { encoding: 'v45-encoding', params: { information_extracted: 1 } } },
    } } as never
    await generateAIImage('scene', {} as never, '', 'inlay', {
      nai: { model: 'nai-diffusion-4-5-full', width: 1024, height: 1024 },
    })
    expect(requestParameters().skip_cfg_above_sigma).toBeCloseTo(1024 * 0.05766)
    expect(requestParameters().reference_image_multiple).toEqual(['v45-encoding'])

    db.NAIImgModel = 'nai-diffusion-4-5-full'
    await generateAIImage('scene', {} as never, '', 'inlay', { nai: { model: 'nai-diffusion-5-full' } })
    expect(requestParameters(1).skip_cfg_above_sigma).toBeNull()
    expect(requestParameters(1).reference_image_multiple).toEqual([])
  })

  test('uses the effective resolution for Variety+ on supported older models', async () => {
    db.NAIImgModel = 'nai-diffusion-4-5-full'
    db.NAIImgConfig.variety_plus = true
    await generateAIImage('scene', {} as never, '', 'inlay', { nai: { width: 1024, height: 1024 } })
    expect(requestParameters().skip_cfg_above_sigma).toBeCloseTo(1024 * 0.05766)
  })

  test('supports named V5 medium requests without attaching Vibe encodings', async () => {
    db.NAIImgModel = 'nai-diffusion-4-5-full'
    db.NAIImgConfig.reference_mode = 'vibe'
    db.NAIImgConfig.vibe_data = { encodings: {
      'v4-5full': { example: { encoding: 'v45-encoding', params: { information_extracted: 1 } } },
    } } as never
    const result = await generateAIImage('scene | person', {} as never, 'lowres | blur', 'inlay', {
      name: 'named-inlay', nai: { model: 'nai-diffusion-5-full-medium' },
    })
    expect(result).toBe('data:image/png;base64,test')
    const body = vi.mocked(globalFetch).mock.calls[0][1].body as any
    expect(body.model).toBe('nai-diffusion-5-full-medium')
    expect(body.parameters.v4_prompt.caption.char_captions).toHaveLength(1)
    expect(body.parameters.reference_image_multiple).toEqual([])
    expect(body.parameters).not.toHaveProperty('name')
  })

  test('treats null and undefined override values as omitted', async () => {
    await generateAIImage('scene', {} as never, '', 'inlay', {
      nai: { model: null, steps: null, scale: undefined, cfg_rescale: 0 },
    } as unknown as ImageGenerationOptions)
    expect(requestParameters()).toMatchObject({ steps: 18, scale: 6, cfg_rescale: 0 })
    expect((vi.mocked(globalFetch).mock.calls[0][1].body as any).model).toBe('nai-diffusion-5-full')
  })

  test.each([
    { steps: 0 }, { steps: 1.5 }, { steps: '20' }, { width: -1 }, { height: Infinity },
    { scale: NaN }, { cfg_rescale: 1.1 }, { uncond_scale: -1 },
    { seed: -1 }, { seed: 4294967296 }, { extra_noise_seed: 1.5 },
    { sampler: 'unknown' }, { noise_schedule: '' }, { cfg: 7 }, { model: 'other-model' },
    { model: '' }, { model: 5 }, { model: 'NovelAI Diffusion V5' },
    { model_name: 'NovelAI Diffusion V5' }, { model_hash: '0ADF9AB7' },
  ])('rejects invalid overrides before any network call: %j', async (nai) => {
    expect(await generateAIImage('scene', {} as never, '', 'inlay', { nai } as ImageGenerationOptions)).toBe(false)
    expect(globalFetch).not.toHaveBeenCalled()
    expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('options.nai.'))
  })

  test('accepts zero scale and the largest unsigned 32-bit seeds', async () => {
    await generateAIImage('scene', {} as never, '', 'inlay', {
      nai: { scale: 0, seed: 4294967295, extra_noise_seed: 4294967295 },
    })
    expect(requestParameters()).toMatchObject({ scale: 0, seed: 4294967295, extra_noise_seed: 4294967295 })
  })

  test('does not apply NAI overrides to another image provider', async () => {
    db.sdProvider = 'webui'
    expect(await generateAIImage('scene', {} as never, '', 'inlay', { nai: { steps: 20 } })).toBe(false)
    expect(globalFetch).not.toHaveBeenCalled()
    expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('NovelAI image provider'))
  })

  test('sends aligned character JSON with base-only input and negative_prompt, alongside overrides', async () => {
    const result = await generateAIImage('style, 1boy, 1girl | boy on the left | girl on the right', {} as never,
      'lowres | | blue eyes', 'inlay', { nai: { steps: 20, scale: 7, seed: 0 } })
    const body = vi.mocked(globalFetch).mock.calls[0][1].body as any
    expect(result).toBe('data:image/png;base64,test')
    expect(body.input).toBe('style, 1boy, 1girl')
    expect(body.parameters).toMatchObject({ steps: 20, scale: 7, seed: 0, negative_prompt: 'lowres', use_coords: false })
    expect(body.parameters.v4_prompt).toEqual({
      caption: {
        base_caption: body.input,
        char_captions: [
          { char_caption: 'boy on the left', centers: [{ x: 0.5, y: 0.5 }] },
          { char_caption: 'girl on the right', centers: [{ x: 0.5, y: 0.5 }] },
        ],
      }, use_coords: false, use_order: true,
    })
    expect(body.parameters.v4_negative_prompt).toEqual({
      caption: {
        base_caption: 'lowres',
        char_captions: [
          { char_caption: '', centers: [{ x: 0.5, y: 0.5 }] },
          { char_caption: 'blue eyes', centers: [{ x: 0.5, y: 0.5 }] },
        ],
      }, legacy_uc: false,
    })
  })

  test('keeps two empty negative character slots from a module-style request', async () => {
    await generateAIImage('style | A | B', {} as never, 'lowres, , |  | ', 'inlay')
    expect(requestParameters().v4_negative_prompt.caption).toEqual({
      base_caption: 'lowres, ,',
      char_captions: [
        { char_caption: '', centers: [{ x: 0.5, y: 0.5 }] },
        { char_caption: '', centers: [{ x: 0.5, y: 0.5 }] },
      ],
    })
  })

  test.each([
    ['scene | ', ''], ['scene | A', 'negative | |'], ['scene' + ' | character'.repeat(23), ''],
  ])('blocks invalid character layouts before network access: %s', async (positive, negative) => {
    expect(await generateAIImage(positive, {} as never, negative, 'inlay')).toBe(false)
    expect(globalFetch).not.toHaveBeenCalled()
    expect(notifyError).toHaveBeenCalledWith(expect.stringContaining('NovelAI'))
  })

  test('preserves legacy pipe requests for V3', async () => {
    db.NAIImgModel = 'nai-diffusion-3'
    await generateAIImage('scene | A | B', {} as never, 'lowres | |', 'inlay')
    const body = vi.mocked(globalFetch).mock.calls[0][1].body as any
    expect(body.input).toBe('scene | A | B')
    expect(body.parameters.negative_prompt).toBe('lowres | |')
    expect(body.parameters.v4_prompt.caption.char_captions).toEqual([])
  })

  test('keeps pipe strings intact for another provider', async () => {
    db.sdProvider = 'webui'
    db.webUiUrl = 'https://example.invalid'
    db.sdConfig = {} as never
    vi.mocked(globalFetch).mockResolvedValue({ ok: true, data: { images: ['test'] } } as never)
    await generateAIImage('scene | A | B', {} as never, 'negative | |', 'inlay')
    const body = vi.mocked(globalFetch).mock.calls[0][1].body as any
    expect(body.prompt).toBe('scene | A | B')
    expect(body.negative_prompt).toBe('negative | |')
  })
})
