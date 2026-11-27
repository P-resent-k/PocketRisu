import { describe, expect, test } from 'vitest'
import { buildNAICharacterPrompts } from './naiCharacterPrompts'

const V5 = 'nai-diffusion-5-full'

function captions(prompts: ReturnType<typeof buildNAICharacterPrompts>) {
    return {
        positive: prompts.positive.char_captions.map(item => item.char_caption),
        negative: prompts.negative.char_captions.map(item => item.char_caption),
    }
}

describe('NovelAI character prompts', () => {
    test('splits scene and characters while preserving empty negative slots', () => {
        const result = buildNAICharacterPrompts(V5, 'style, 1boy, 1girl | boy on the left | girl on the right', 'lowres | | blue eyes')
        expect(result.positive.base_caption).toBe('style, 1boy, 1girl')
        expect(result.negative.base_caption).toBe('lowres')
        expect(captions(result)).toEqual({
            positive: ['boy on the left', 'girl on the right'],
            negative: ['', 'blue eyes'],
        })
        for (const character of [...result.positive.char_captions, ...result.negative.char_captions]) {
            expect(character.centers).toEqual([{ x: 0.5, y: 0.5 }])
        }
    })

    test.each(['lowres', 'lowres |', 'lowres | |'])('pads or preserves empty negatives: %s', (negative) => {
        expect(captions(buildNAICharacterPrompts(V5, 'scene | A | B', negative))).toEqual({
            positive: ['A', 'B'], negative: ['', ''],
        })
    })

    test('does not duplicate a common negative into individual character slots', () => {
        const result = buildNAICharacterPrompts(V5, 'scene | A | B | C', 'lowres | red hair')
        expect(result.negative.base_caption).toBe('lowres')
        expect(captions(result).negative).toEqual(['red hair', '', ''])
    })

    test('preserves multiline descriptions, panel suffixes, weights, and text blocks', () => {
        const result = buildNAICharacterPrompts(V5,
            'style\nPanel 1: indoors\nPanel 2: outdoors | 1.2::red hair::\nWaving, panel 1. Text: Hello! | red hair, panel 2', '')
        expect(result.positive.base_caption).toBe('style\nPanel 1: indoors\nPanel 2: outdoors')
        expect(captions(result).positive).toEqual([
            '1.2::red hair::\nWaving, panel 1. Text: Hello!', 'red hair, panel 2',
        ])
    })

    test('keeps existing single-prompt whitespace and empty character arrays', () => {
        const result = buildNAICharacterPrompts(V5, '  scene\n', '\nlowres  ')
        expect(result).toEqual({
            positive: { base_caption: '  scene\n', char_captions: [] },
            negative: { base_caption: '\nlowres  ', char_captions: [] },
        })
    })

    test('allows an empty common prompt before a character', () => {
        expect(captions(buildNAICharacterPrompts(V5, '| girl', '| lowres'))).toEqual({
            positive: ['girl'], negative: ['lowres'],
        })
    })

    test('unescapes literal pipes without touching other backslashes', () => {
        const result = buildNAICharacterPrompts(V5,
            String.raw`style \(medium\), Text: A\|B | girl, sign: C\|D`, String.raw`text: E\|F | logo\|signature`)
        expect(result.positive.base_caption).toBe(String.raw`style \(medium\), Text: A|B`)
        expect(result.negative.base_caption).toBe('text: E|F')
        expect(captions(result)).toEqual({ positive: ['girl, sign: C|D'], negative: ['logo|signature'] })
        expect(buildNAICharacterPrompts(V5, String.raw`A\|B`, '').positive).toEqual({ base_caption: 'A|B', char_captions: [] })
    })

    test('handles odd/even backslashes at pipes and preserves trailing backslashes', () => {
        const result = buildNAICharacterPrompts(V5, String.raw`scene\\| girl\\\|sign`, '')
        expect(result.positive.base_caption).toBe('scene\\')
        expect(captions(result).positive).toEqual([String.raw`girl\|sign`])
        expect(buildNAICharacterPrompts(V5, 'scene\\\\', '').positive.base_caption).toBe('scene\\\\')
    })

    test.each(['scene |', 'scene | A || B', 'scene | \n | B'])('rejects empty positive slots: %s', positive => {
        expect(() => buildNAICharacterPrompts(V5, positive, '')).toThrow('긍정 프롬프트가 비어')
    })

    test.each([['scene', 'lowres | A'], ['scene | A', 'lowres | |']])('rejects extra negative slots: %s / %s', (positive, negative) => {
        expect(() => buildNAICharacterPrompts(V5, positive, negative)).toThrow('보다 많습니다')
    })

    test.each([
        ['nai-diffusion-4-full', 6], ['nai-diffusion-4-curated', 6], ['nai-diffusion-4-curated-preview', 6],
        ['nai-diffusion-4-5-full', 6], ['nai-diffusion-4-5-curated', 6],
        ['nai-diffusion-5-full', 22], ['nai-diffusion-5-curated', 22],
        ['nai-diffusion-5-full-medium', 22],
    ])('accepts the limit and rejects overflow on %s', (model, limit) => {
        const prompt = 'scene' + ' | character'.repeat(Number(limit))
        expect(buildNAICharacterPrompts(String(model), prompt, '').positive.char_captions).toHaveLength(Number(limit))
        expect(() => buildNAICharacterPrompts(String(model), prompt + ' | extra', '')).toThrow('최대')
    })

    test.each(['nai-diffusion-3', 'nai-diffusion-furry-3', 'nai-diffusion-2', 'custom-model'])('keeps legacy pipe syntax untouched on %s', model => {
        const positive = String.raw`scene | A\|B |`
        const negative = 'lowres | | extra |'
        expect(buildNAICharacterPrompts(model, positive, negative)).toEqual({
            positive: { base_caption: positive, char_captions: [] },
            negative: { base_caption: negative, char_captions: [] },
        })
    })
})
