import type { CartoonPlan } from '@shared/cartoon'
import { makeCartoonEngine, type CartoonRenderer } from './engine'

/**
 * Export-only supersampling on top of the 3D engine, which stays a pure function of time: the world is rendered larger
 * and scaled down, so outlines, thin props and far scenery stop stair-stepping and crawling. Every pixel size in the
 * engine (ink widths, lens blur, grain) already scales with the output height, so the bigger frame is the same picture
 * with more samples; the preview has to stay real time and skips it. The flat look is Canvas 2D, antialiased already.
 *
 * Motion blur was tried here and left out (docs/keputusan-teknis.md): a few averaged moments show separate ghost copies
 * of the thin ink lines, and enough moments to hide them cost 7-8x the render time. Smooth motion comes from 60 fps.
 */
/** The supersampled frame stays within the height the ink shader's search radius was sized for (pxScale 1.5). */
const MAX_INNER = 2880

class SupersampledRenderer implements CartoonRenderer {
  readonly output: HTMLCanvasElement
  private context: CanvasRenderingContext2D

  constructor(private engine: CartoonRenderer, private width: number, private height: number) {
    this.output = Object.assign(document.createElement('canvas'), { width, height })
    this.context = this.output.getContext('2d')!
    this.context.imageSmoothingEnabled = true
    this.context.imageSmoothingQuality = 'high'
  }

  renderAt(t: number): void {
    this.engine.renderAt(t)
    this.context.drawImage(this.engine.output, 0, 0, this.width, this.height)
  }

  dispose(): void {
    this.engine.dispose()
  }
}

/** The export window's engine: the 3D world supersampled up to 1.5-2x, the flat look as it is. */
export function makeExportEngine(plan: CartoonPlan, width: number, height: number): CartoonRenderer {
  const scale = plan.style === 'flat' ? 1 : Math.max(1, Math.min(2, MAX_INNER / Math.max(width, height)))
  if (scale <= 1) return makeCartoonEngine(plan, width, height)
  // Even sizes, as the engine's half-size buffers expect.
  const even = (n: number): number => Math.round(n / 2) * 2
  return new SupersampledRenderer(makeCartoonEngine(plan, even(width * scale), even(height * scale)), width, height)
}
