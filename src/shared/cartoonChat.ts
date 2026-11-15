export interface CartoonMessage {
  sender: string
  text: string
  side: 'incoming' | 'outgoing'
  /** Scene-local seconds; typing precedes the complete, readable message. */
  typingAt: number
  at: number
}

export interface CartoonChat {
  title: string
  start: number
  end: number
  position: 'left' | 'right' | 'center'
  mode: 'phone' | 'panel'
  messages: CartoonMessage[]
}

const words = (v: unknown, max: number): string => typeof v === 'string' ? v.trim().slice(0, max) : ''
const time = (v: unknown, min: number, max: number): number => typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min

export function readCartoonChat(value: unknown, from: number, to: number): CartoonChat | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  const start = time(v.start, from, to), end = time(v.end, start, to)
  if (end <= start || !Array.isArray(v.messages)) return null
  const messages: CartoonMessage[] = v.messages.slice(0, 12).flatMap((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
    const m = raw as Record<string, unknown>, text = words(m.text, 180)
    const at = time(m.at, start, end)
    if (!text || at >= end) return []
    return [{ text, sender: words(m.sender, 40), side: m.side === 'outgoing' ? 'outgoing' as const : 'incoming' as const,
      at, typingAt: time(m.typingAt, start, at) }]
  }).sort((a, b) => a.at - b.at)
  // Only the next message types; an earlier message cannot appear to type again after it was sent.
  messages.forEach((m, i) => { m.typingAt = Math.max(m.typingAt, i ? messages[i - 1].at : start) })
  return messages.length ? { title: words(v.title, 60) || 'Percakapan', start, end,
    position: v.position === 'left' || v.position === 'right' ? v.position : 'center',
    mode: v.mode === 'phone' ? 'phone' : 'panel', messages } : null
}

/** No playback state: seeking backwards gives the same messages as a fresh export at that instant. */
export function cartoonChatAt(chat: CartoonChat | null | undefined, t: number): { messages: CartoonMessage[]; typing: CartoonMessage | null } | null {
  if (!chat || t < chat.start || t >= chat.end) return null
  const messages = chat.messages.filter((m) => m.at <= t)
  const next = chat.messages.find((m) => m.at > t)
  return { messages, typing: next && t >= next.typingAt ? next : null }
}

export function retimeCartoonChat(chat: CartoonChat | null | undefined, scale: number): CartoonChat | null {
  return chat ? { ...chat, start: chat.start * scale, end: chat.end * scale,
    messages: chat.messages.map((m) => ({ ...m, at: m.at * scale, typingAt: m.typingAt * scale })) } : null
}

export function cartoonChatLayout(chat: CartoonChat, width: number, height: number): { x: number; y: number; w: number; h: number; unit: number } {
  const portrait = height > width, phone = chat.mode === 'phone'
  const w = phone ? Math.min(width * .84, height * .42) : width * (portrait ? .84 : .44)
  const h = phone ? Math.min(height * .78, w * 1.86) : height * .7
  const x = chat.position === 'left' ? width * .045 : chat.position === 'right' ? width * .955 - w : (width - w) / 2
  return { x, y: height * .1, w, h, unit: w / 320 }
}

export const CARTOON_CHAT_RULES = [
  'A shot can include chat: a readable timed messaging insert, or null when no messages are shown. This is a fictional messaging UI, not a live WhatsApp connection.',
  'chat fields: title, start/end (seconds within this scene and shot), position left/right/center, mode phone (phone insert) or panel (floating conversation), messages (at most 12). Each message has sender, exact text (at most 180 characters), side incoming/outgoing, typingAt, at (when its complete text appears). Preserve user-provided message wording; do not invent messages, private information or product claims from a reference screenshot.',
  'Use chat only when narration or user direction calls for messages. Separate spoken narration from on-screen message text; do not put stage directions in narration. Give messages reading time, usually 1.5–3 seconds, and split long exchanges across shots. Later shots repeat earlier messages only if the conversation is meant to remain visible.',
  'For a chat insert keep the camera calm. A center phone is the focus; for side panels stage the main reaction on the opposite side, keep labels clear of the panel and leave the lower caption area free. The character reads, reacts, then types; a message does not make every character talk.'
].join('\n')
