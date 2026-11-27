interface NAICharacterCaption {
    char_caption: string
    centers: { x: number, y: number }[]
}

interface NAICaption {
    base_caption: string
    char_captions: NAICharacterCaption[]
}

// Keep legacy prompt mixing intact on models without character prompts.
const CHARACTER_LIMITS: Record<string, number> = {
    'nai-diffusion-4-full': 6,
    'nai-diffusion-4-curated': 6,
    'nai-diffusion-4-curated-preview': 6,
    'nai-diffusion-4-5-full': 6,
    'nai-diffusion-4-5-curated': 6,
    'nai-diffusion-5-full': 22,
    'nai-diffusion-5-full-medium': 22,
    'nai-diffusion-5-curated': 22,
}

/**
 * Split unescaped pipes, retaining empty slots. Backslashes only act as escapes
 * immediately before a pipe: \| is literal, \\| ends a slot with a backslash.
 * Other escapes (including escaped tag parentheses) pass through untouched.
 */
function splitPrompt(prompt: string): string[] {
    const parts: string[] = []
    let current = ''
    for (let index = 0; index < prompt.length; index++) {
        const char = prompt[index]
        if (char === '\\') {
            const start = index
            while (prompt[index] === '\\') index++
            const count = index - start
            if (prompt[index] === '|') {
                current += '\\'.repeat(Math.floor(count / 2))
                if (count % 2 === 1) {
                    current += '|'
                } else {
                    parts.push(current)
                    current = ''
                }
            } else {
                current += '\\'.repeat(count)
                index--
            }
        } else if (char === '|') {
            parts.push(current)
            current = ''
        } else {
            current += char
        }
    }
    parts.push(current)
    // With no separator, preserve whitespace in existing single-prompt calls.
    return parts.length === 1 ? parts : parts.map(part => part.trim())
}

function characterCaption(prompt: string): NAICharacterCaption {
    // Coordinates are placeholders only; the request keeps use_coords=false.
    return { char_caption: prompt, centers: [{ x: 0.5, y: 0.5 }] }
}

/** Turn base | character... into aligned positive/negative captions. */
export function buildNAICharacterPrompts(model: string, positive: string, negative: string): {
    positive: NAICaption
    negative: NAICaption
} {
    const limit = Object.hasOwn(CHARACTER_LIMITS, model) ? CHARACTER_LIMITS[model] : undefined
    if (limit === undefined) {
        return {
            positive: { base_caption: positive, char_captions: [] },
            negative: { base_caption: negative, char_captions: [] },
        }
    }

    const [basePositive, ...characters] = splitPrompt(positive)
    const [baseNegative, ...negatives] = splitPrompt(negative)
    if (characters.length > limit) {
        throw new Error(`NovelAI ${model}: 최대 ${limit}개의 캐릭터 프롬프트를 지원합니다. 현재 ${characters.length}개입니다.`)
    }
    const emptyIndex = characters.findIndex(prompt => prompt === '')
    if (emptyIndex !== -1) {
        throw new Error(`NovelAI: ${emptyIndex + 1}번째 캐릭터의 긍정 프롬프트가 비어 있습니다. 불필요한 | 구분자를 제거하세요.`)
    }
    if (negatives.length > characters.length) {
        throw new Error(`NovelAI: 캐릭터 부정 프롬프트가 ${negatives.length}개로 긍정 프롬프트 ${characters.length}개보다 많습니다. | 구분자와 순서를 확인하세요.`)
    }

    return {
        positive: {
            base_caption: basePositive,
            char_captions: characters.map(characterCaption),
        },
        negative: {
            base_caption: baseNegative,
            char_captions: characters.map((_, index) => characterCaption(negatives[index] ?? '')),
        },
    }
}
