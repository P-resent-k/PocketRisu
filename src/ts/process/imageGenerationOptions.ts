import { isNAICharacterList, type NAIImageGenOptions } from './naiCharacterPrompts'
import type { NAIImgConfig } from '../storage/database.svelte'

export type ImageOrientation = 'landscape' | 'portrait'

/** Request-local overrides. Omitted values keep the Other Bots settings. */
export interface NAIImageGenerationOptions {
    model?: string
    steps?: number
    scale?: number
    cfg_rescale?: number
    width?: number
    height?: number
    sampler?: string
    noise_schedule?: string
    seed?: number
    extra_noise_seed?: number
    uncond_scale?: number
}

export interface ImageGenerationOptions extends NAIImageGenOptions {
    name?: string
    orientation?: ImageOrientation
    nai?: NAIImageGenerationOptions
}

// These names match the samplers and schedules offered in Other Bots settings.
const SAMPLERS = new Set([
    'k_euler_ancestral', 'k_dpmpp_2s_ancestral', 'k_dpmpp_2m_sde',
    'k_euler', 'k_dpmpp_2m', 'k_dpmpp_sde', 'k_dpmpp_2s', 'ddim_v3',
])
const NOISE_SCHEDULES = new Set(['native', 'karras', 'exponential', 'polyexponential'])
// Request model IDs, not the model_name/model_hash metadata of a generated PNG.
export const NAI_IMAGE_MODELS = new Set([
    'nai-diffusion-5-full', 'nai-diffusion-5-curated', 'nai-diffusion-5-full-medium',
    'nai-diffusion-4-5-full', 'nai-diffusion-4-5-curated',
    'nai-diffusion-4-full', 'nai-diffusion-4-curated', 'nai-diffusion-4-curated-preview',
    'nai-diffusion-3', 'nai-diffusion-furry-3', 'nai-diffusion-2',
])
const POSITIVE_INTEGERS = new Set(['steps', 'width', 'height'])
const SEEDS = new Set(['seed', 'extra_noise_seed'])

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Validate the untyped Lua/JS boundary without coercing strings or dropping zeroes. */
export function validateImageGenerationOptions(options: unknown, provider?: string): string | undefined {
    if (options == null) return
    if (!isRecord(options)) return 'Image generation options must be an object.'
    for (const key of Object.keys(options)) {
        if (!['orientation', 'nai', 'name', 'characters', 'use_coords'].includes(key)) return `Unknown image generation option: ${key}`
    }
    if (options.orientation != null && options.orientation !== 'landscape' && options.orientation !== 'portrait') {
        return 'Image orientation must be landscape or portrait, received ' + String(options.orientation)
    }
    if (!isNAICharacterList(options.characters)) return 'Image characters must be a list with no gaps or named keys'
    if (options.nai == null) return
    if (!isRecord(options.nai)) return 'Image generation options.nai must be an object.'
    if (provider !== undefined && provider !== 'novelai') {
        return 'Image generation options.nai requires the NovelAI image provider.'
    }

    for (const [key, value] of Object.entries(options.nai)) {
        const field = `options.nai.${key}`
        if (key === 'model_name' || key === 'model_hash') {
            return `${field}는 결과 메타데이터입니다. 모델 선택에는 options.nai.model을 사용하세요. 예: nai-diffusion-5-full`
        }
        if (key === 'model' || key === 'sampler' || key === 'noise_schedule') {
            const choices = key === 'model' ? NAI_IMAGE_MODELS : key === 'sampler' ? SAMPLERS : NOISE_SCHEDULES
            if (value != null && (typeof value !== 'string' || !choices.has(value))) {
                return `${field} must be one of: ${[...choices].join(', ')}`
            }
            continue
        }
        if (!POSITIVE_INTEGERS.has(key) && !SEEDS.has(key) &&
            key !== 'scale' && key !== 'cfg_rescale' && key !== 'uncond_scale') {
            return `Unknown image generation option: ${field}`
        }
        if (value == null) continue
        if (typeof value !== 'number' || !Number.isFinite(value)) return `${field} must be a finite number.`
        if (POSITIVE_INTEGERS.has(key) && (!Number.isSafeInteger(value) || value <= 0)) {
            return `${field} must be a positive safe integer.`
        }
        if (SEEDS.has(key) && (!Number.isInteger(value) || value < 0 || value > 0xffffffff)) {
            return `${field} must be an integer from 0 to 4294967295.`
        }
        if (key === 'cfg_rescale' && (value < 0 || value > 1)) return `${field} must be between 0 and 1.`
        if ((key === 'scale' || key === 'uncond_scale') && value < 0) return `${field} must be non-negative.`
    }
}

type NAIImageDefaults = Pick<NAIImgConfig,
    'steps' | 'scale' | 'cfg_rescale' | 'width' | 'height' | 'sampler' | 'noise_schedule'>

/** Call after validation. Never mutate the shared settings or the caller's options. */
export function resolveNAIImageParameters(defaults: NAIImageDefaults, options?: ImageGenerationOptions) {
    const nai = options?.nai
    return {
        steps: nai?.steps ?? defaults.steps,
        scale: nai?.scale ?? defaults.scale,
        cfg_rescale: nai?.cfg_rescale ?? defaults.cfg_rescale,
        sampler: nai?.sampler ?? defaults.sampler,
        noise_schedule: nai?.noise_schedule ?? defaults.noise_schedule,
        ...applyImageOrientation(nai?.width ?? defaults.width, nai?.height ?? defaults.height, options?.orientation),
        uncond_scale: nai?.uncond_scale ?? 1,
        seed: nai?.seed,
        extra_noise_seed: nai?.extra_noise_seed,
    }
}

/** Places the longer edge on the requested axis, after applying size overrides. */
export function applyImageOrientation(width: number, height: number, orientation?: ImageOrientation) {
    if (!orientation) return { height, width }
    const longerEdge = Math.max(height, width)
    const shorterEdge = Math.min(height, width)
    return orientation === 'landscape'
        ? { height: shorterEdge, width: longerEdge }
        : { height: longerEdge, width: shorterEdge }
}
