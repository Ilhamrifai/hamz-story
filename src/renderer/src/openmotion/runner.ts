import * as THREE from 'three'
import { gsap } from 'gsap'
import { readOpenMotionSource, type OpenMotionSource } from '@shared/openMotion'
import reconstructionCode from './vendor/reconstruction.js?raw'

// Upstream's browser helper is isolated here with authored code, never in the application renderer or main process.
new Function(reconstructionCode)()
const reconstruction = (window as unknown as { OpenMotionReconstruction: unknown }).OpenMotionReconstruction
const root = document.getElementById('stage')!
let draw: ((time: number) => void) | null = null
let duration = 1
let channel = ''

declare global {
  interface Window {
    __openMotion: {
      load(source: OpenMotionSource, width: number, height: number, seconds: number): void
      frame(time: number): Promise<void>
    }
  }
}

window.__openMotion = {
  load(source, width, height, seconds) {
    const clean = readOpenMotionSource(source)
    if (![width, height, seconds].every(Number.isFinite) || width < 16 || height < 16 || seconds < 0.3 || seconds > 60)
      throw new Error('Ukuran atau durasi OpenMotion tidak valid.')
    gsap.globalTimeline.clear()
    gsap.ticker.sleep()
    root.replaceChildren()
    root.style.width = `${width}px`
    root.style.height = `${height}px`
    root.innerHTML = clean.html
    document.getElementById('scene-style')!.textContent = clean.css
    duration = seconds
    draw = new Function('THREE', 'gsap', 'root', 'w', 'h', 'duration', 'reconstruction', `"use strict";\n${clean.code}`)(THREE, gsap, root, width, height, seconds, reconstruction) as typeof draw
    gsap.ticker.sleep()
    if (typeof draw !== 'function') throw new Error('Kode harus mengembalikan fungsi render(t). Susun ulang adegannya.')
    draw(0)
  },
  async frame(time) {
    if (!draw || !Number.isFinite(time)) throw new Error('Adegan belum siap atau waktu tidak valid.')
    draw(Math.max(0, Math.min(duration - 0.00001, time)))
    // Capture waits for browser paint, including DOM layout and the WebGL surface, at exactly the requested time.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  }
}

// Sandboxed preview frames have no preload or same-origin access to the app; only their owning parent drives time.
window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== parent || !event.data || event.data.type !== 'openmotion') return
  const value = event.data
  if (typeof value.channel !== 'string' || value.channel.length > 100) return
  if (channel && value.channel !== channel) return
  channel = value.channel
  void (async () => {
    if (value.action === 'load') window.__openMotion.load(value.source, value.width, value.height, value.duration)
    else if (value.action !== 'seek') return
    await window.__openMotion.frame(value.time ?? 0)
    parent.postMessage({ type: 'openmotion-result', channel, request: value.request, ready: true }, '*')
  })().catch((error) => parent.postMessage({ type: 'openmotion-result', channel, request: value.request,
    error: String(error instanceof Error ? error.message : error).slice(0, 300) }, '*'))
})
if (parent !== window) parent.postMessage({ type: 'openmotion-boot' }, '*')
