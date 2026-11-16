/**
 * Keeping a clip's cast in step with the project's characters. A picture is drawn from the clip's ticked characters
 * (their sheets go along as references), so a character added or renamed after the script was written used to be
 * missing from every picture until each clip was ticked by hand. Matching is by whole name, case-insensitive, so
 * "Adik" matches "adik," but not "adiknya" (a different word that only starts the same).
 */

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const pattern = (name: string, flags = 'iu'): RegExp => new RegExp(`(^|[^\\p{L}\\p{N}])(${escape(name.trim())})(?=$|[^\\p{L}\\p{N}])`, flags)

export function mentionsName(text: string, name: string): boolean {
  return name.trim().length >= 2 && pattern(name).test(text)
}

/** Ids of the characters any of the texts names. */
export function mentionedCast(characters: readonly { id: string; name: string }[], texts: readonly string[]): string[] {
  const all = texts.filter(Boolean).join('\n')
  return characters.filter((c) => mentionsName(all, c.name)).map((c) => c.id)
}

/** The ticked characters plus anyone the picture's own description names: what a picture must be drawn with. */
export function castForPicture<T extends { id: string; name: string }>(characters: readonly T[], ticked: readonly string[], prompt: string): T[] {
  const named = new Set(mentionedCast(characters, [prompt]))
  return characters.filter((c) => ticked.includes(c.id) || named.has(c.id))
}

/** Replaces a whole-word name in a text, keeping what stands before it. */
export function renameInText(text: string, from: string, to: string): string {
  if (!text || from.trim().length < 2 || !to.trim() || from.trim() === to.trim()) return text
  return text.replace(pattern(from, 'giu'), (_, before: string) => `${before}${to.trim()}`)
}
