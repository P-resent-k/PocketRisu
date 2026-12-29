const LEGACY_ANGLE_TAG_RE = /<(?:user|char|bot)>/i

/**
 * Conservative check for any CBS syntax that either RapidCBS or the legacy JS
 * parser can transform: `{{`, `{#` (including unclosed legacy `{#` openers),
 * or case-insensitive `<user>` / `<char>` / `<bot>`.
 */
export function hasPotentialCbs(text: string): boolean {
    if (!text) return false
    if (text.includes('{{') || text.includes('{#')) return true
    return text.includes('<') && LEGACY_ANGLE_TAG_RE.test(text)
}
