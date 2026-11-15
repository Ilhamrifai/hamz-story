import { cartoonChatAt, cartoonChatLayout, type CartoonChat, type CartoonMessage } from '@shared/cartoonChat'

function lines(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const character of Array.from(paragraph)) {
      if (line && context.measureText(line + character).width > width) {
        const space = line.lastIndexOf(' ')
        if (space > line.length / 2) { out.push(line.slice(0, space)); line = line.slice(space + 1) + character }
        else { out.push(line); line = character }
      } else line += character
    }
    out.push(line.trimEnd())
  }
  return out
}

function short(context: CanvasRenderingContext2D, text: string, width: number): string {
  const chars = Array.from(text)
  if (context.measureText(text).width <= width) return text
  while (chars.length && context.measureText(chars.join('') + '…').width > width) chars.pop()
  return chars.join('') + '…'
}

/** Canvas overlay shared by the live preview and the hidden video renderer, with no network or DOM chat state. */
export function drawCartoonChat(context: CanvasRenderingContext2D, chat: CartoonChat | null | undefined, t: number, width: number, height: number): void {
  const state = cartoonChatAt(chat, t)
  if (!chat || !state) return
  const phone = chat.mode === 'phone'
  const { x, y, w, h, unit } = cartoonChatLayout(chat, width, height)
  const pad = 12 * unit, font = 17 * unit, header = 64 * unit
  context.save()
  context.textAlign = 'left'; context.textBaseline = 'top'
  if (phone) {
    context.fillStyle = '#1b2328'
    context.beginPath(); context.roundRect(x - 7 * unit, y - 10 * unit, w + 14 * unit, h + 20 * unit, 27 * unit); context.fill()
  }
  context.beginPath(); context.roundRect(x, y, w, h, 18 * unit); context.clip()
  context.fillStyle = '#efeae2'; context.fillRect(x, y, w, h)
  context.fillStyle = '#075e54'; context.fillRect(x, y, w, header)
  context.fillStyle = '#ffffff'; context.font = `700 ${19 * unit}px sans-serif`
  context.fillText(short(context, chat.title, w - pad * 2), x + pad, y + 12 * unit)
  context.font = `${12 * unit}px sans-serif`; context.fillStyle = '#d5e9e5'
  context.fillText('Percakapan', x + pad, y + 38 * unit)
  const bodyY = y + header + pad, bodyH = h - header - pad * 2
  context.beginPath(); context.rect(x, bodyY, w, bodyH); context.clip()
  const messageWidth = w * .85, lineH = font * 1.35
  const cards: { message: CartoonMessage; content: string[]; height: number; typing: boolean }[] = state.messages.map((message) => {
    context.font = `${font}px sans-serif`
    const content = lines(context, message.text, messageWidth - pad * 2)
    return { message, content, height: pad * 2 + font * .9 + content.length * lineH + 7 * unit, typing: false }
  })
  if (state.typing) cards.push({ message: state.typing, content: [], height: pad * 2 + font * 2, typing: true })
  const total = cards.reduce((sum, c) => sum + c.height + 9 * unit, 0)
  let top = bodyY - Math.max(0, total - bodyH)
  for (const card of cards) {
    const outgoing = card.message.side === 'outgoing'
    const left = outgoing ? x + w - messageWidth - pad : x + pad
    const age = card.typing ? t - card.message.typingAt : t - card.message.at
    const enter = Math.max(0, Math.min(1, age / .16))
    const cy = top + (1 - enter) * 8 * unit
    context.globalAlpha = enter
    context.fillStyle = outgoing ? '#d9fdd3' : '#ffffff'
    context.beginPath(); context.roundRect(left, cy, messageWidth, card.height, 10 * unit); context.fill()
    context.fillStyle = outgoing ? '#245c36' : '#075e54'; context.font = `700 ${font * .8}px sans-serif`
    const sender = card.message.sender || (outgoing ? 'Kamu' : 'Kontak')
    context.fillText(short(context, sender, messageWidth - pad * 2), left + pad, cy + pad)
    const textY = cy + pad + font * 1.05
    if (card.typing) {
      for (let i = 0; i < 3; i++) {
        context.globalAlpha = enter * (.4 + .6 * (.5 + .5 * Math.sin((t - card.message.typingAt) * 7 - i * .9)))
        context.fillStyle = '#6b7c7c'; context.beginPath()
        context.arc(left + pad + 5 * unit + i * 12 * unit, textY + 8 * unit, 3 * unit, 0, Math.PI * 2); context.fill()
      }
    } else {
      context.fillStyle = '#172121'; context.font = `${font}px sans-serif`
      card.content.forEach((line, i) => context.fillText(line, left + pad, textY + i * lineH))
    }
    top += card.height + 9 * unit
  }
  context.restore()
}
