// Offline checks of the Clipper rules shared by the preview and the render (src/shared/clipper.ts): word times from
// YouTube captions, cuts from transcript lines, screens and crops, stored settings, the render key and the camera path
// of a screen that follows a face, the small screen and title bar, zooms, and the music and sound effect rules. No
// accounts, user files or network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/clipper-'))
esbuild.buildSync({ entryPoints: [path.join(root, 'src/shared/clipper.ts')], outfile: path.join(work, 'clipper.cjs'), bundle: true, platform: 'node', format: 'cjs', tsconfig: path.join(root, 'tsconfig.node.json') })
const c = require(path.join(work, 'clipper.cjs'))
let checks = 0
const src = { w: 1920, h: 1080 }

// YouTube json3 captions: automatic (one word per segment) and typed (a sentence per event)
{
  const auto = {
    events: [
      { tStartMs: 0, dDurationMs: 4000, segs: [{ utf8: 'okay' }, { utf8: ' chat', tOffsetMs: 400 }, { utf8: ' listen', tOffsetMs: 900 }] },
      { tStartMs: 1500, dDurationMs: 2500, aAppend: 1, segs: [{ utf8: '\n' }] },
      { tStartMs: 2000, dDurationMs: 5000, segs: [{ utf8: 'thirteen' }, { utf8: ' years', tOffsetMs: 600 }] }
    ]
  }
  const words = c.wordsFromJson3(auto)
  assert.deepStrictEqual(words.map((w) => w.text), ['okay', 'chat', 'listen', 'thirteen', 'years'])
  assert.deepStrictEqual(words.map((w) => w.start), [0, 0.4, 0.9, 2, 2.6])
  assert.ok(Math.abs(words[0].end - 0.4) < 1e-9 && Math.abs(words[2].end - 2) < 1e-9, 'a word ends when the next begins')
  assert.ok(Math.abs(words[4].end - 3.8) < 1e-9, 'the last word ends after a moment, not when its caption leaves the screen')
  const typed = c.wordsFromJson3({ events: [{ tStartMs: 1000, dDurationMs: 2000, segs: [{ utf8: 'Halo semua apa kabar' }] }] })
  assert.strictEqual(typed.length, 4)
  assert.ok(typed[0].start === 1 && typed[3].end <= 3.0001 && typed[1].start > typed[0].start, 'a typed sentence shares its time between its words')
  assert.deepStrictEqual(c.wordsFromJson3({}), [])
  assert.deepStrictEqual(c.wordsFromJson3({ events: 'x' }), [])
  checks++
  console.log('PASS YouTube json3 captions: automatic (one word per segment) and typed (a sentence per event)')
}

// transcript lines and cuts
{
  const speech = []
  let t = 0
  const say = (sentence, gap = 0.2) => {
    for (const w of sentence.split(' ')) {
      speech.push({ text: w, start: t, end: t + 0.3 })
      t += 0.35
    }
    t += gap
  }
  for (let i = 0; i < 30; i++) say(`Ini kalimat nomor ${i} yang cukup panjang.`, i % 5 === 4 ? 1.2 : 0.2)
  const lines = c.transcriptLines(speech)
  assert.strictEqual(lines.length, 30, 'one line per sentence')
  assert.ok(lines.every((l, i) => i === 0 || l.start >= lines[i - 1].end), 'lines are in order and do not overlap')
  const dur = t
  const short = c.cutFromLines(lines, 3, 3, dur)
  assert.ok(short && (short.endMs - short.startMs) / 1000 >= 15 && (short.endMs - short.startMs) / 1000 <= 60.7, 'a one-line pick is widened to the minimum length')
  const long = c.cutFromLines(lines, 0, 29, dur)
  assert.ok(long && (long.endMs - long.startMs) / 1000 <= 60.7, 'a pick of everything is narrowed to the maximum length')
  const swapped = c.cutFromLines(lines, 12, 6, dur)
  assert.ok(swapped && swapped.startMs < swapped.endMs, 'first and last may come swapped')
  assert.ok(c.cutFromLines(lines, 500, 900, dur), 'numbers past the end are pulled in')
  assert.strictEqual(c.cutFromLines([], 0, 0, dur), null)
  // The pad never reaches into the neighbouring line.
  const mid = c.cutFromLines(lines, 10, 20, dur)
  assert.ok(mid.startMs / 1000 >= lines[9].end - 1e-6 && mid.endMs / 1000 <= lines[21].start + 1e-6, 'pads stay between the neighbouring lines')
  checks++
  console.log('PASS transcript lines and cuts')
}

// screens
{
  const single = c.toClipperLayout({ kind: 'single' })
  const [v] = c.panelViews(single, src)
  assert.ok(Math.abs(v.src.w / v.src.h - 9 / 16) < 1e-6 && Math.abs(v.src.h - 1080) < 1e-6 && Math.abs(v.src.x - (1920 - 607.5) / 2) < 1e-6, 'one screen is the middle 9:16 of the source')
  const split = c.toClipperLayout({ kind: 'split', splitAt: 0.4, panels: [{ x: 0, y: 0, zoom: 3 }, { x: 1, y: 1, zoom: 1 }] })
  const views = c.panelViews(split, src)
  assert.strictEqual(views.length, 2)
  assert.strictEqual(views[0].dst.h + views[1].dst.h, 1920)
  assert.ok(views[0].dst.h % 2 === 0 && views[1].dst.y === views[0].dst.h, 'two screens meet on an even row')
  for (const p of views) {
    assert.ok(p.src.x >= 0 && p.src.y >= 0 && p.src.x + p.src.w <= 1920 + 1e-6 && p.src.y + p.src.h <= 1080 + 1e-6, 'a crop never leaves the source')
    assert.ok(Math.abs(p.src.w / p.src.h - p.dst.w / p.dst.h) < 1e-6, 'a crop has its screen\'s shape')
  }
  // A dragged rectangle turns into a crop and back into the same rectangle.
  const aspect = views[0].dst.w / views[0].dst.h
  const crop = c.cropFromRect({ x: 100, y: 50, w: 400 }, aspect, src)
  const back = c.cropRect(crop, aspect, src)
  assert.ok(Math.abs(back.x - 100) < 1e-6 && Math.abs(back.y - 50) < 1e-6 && Math.abs(back.w - 400) < 1e-6)
  const fit = c.fitViews(src)
  assert.ok(fit.front.dst.w === 1080 && fit.front.dst.h === 608 && fit.front.dst.y === 656, 'the whole picture sits in the middle at full width')
  const tall = c.fitViews({ w: 1080, h: 1920 })
  assert.ok(tall.front.dst.w === 1080 && tall.front.dst.h === 1920, 'a vertical source fills the frame')
  // A fitted picture can be moved, resized and put on black; untouched, it is stored and drawn as before.
  assert.strictEqual(c.toClipperLayout({ kind: 'fit' }).fit, undefined)
  assert.ok(fit.back && c.fitViews(src, undefined, { bg: 'black', x: 0.5, y: 0.5, zoom: 1 }).back === null, 'black has no blurred copy behind')
  const high = c.fitViews(src, undefined, { bg: 'blur', x: 0.5, y: 0, zoom: 1 }).front
  assert.ok(high.dst.y === 0 && high.dst.h === 608 && high.src.h === 1080, 'dragged up, it stops at the top edge, whole')
  const low = c.fitViews(src, undefined, { bg: 'blur', x: 0.5, y: 1, zoom: 1 }).front
  assert.strictEqual(low.dst.y + low.dst.h, 1920)
  // Twice the size is wider than the frame: it always covers the width and shows the part inside it.
  const wide = c.fitViews(src, undefined, { bg: 'black', x: 0.5, y: 0.5, zoom: 2 }).front
  assert.ok(wide.dst.x === 0 && wide.dst.w === 1080 && wide.dst.h === 1216 && Math.abs(wide.src.w - 960) < 1e-6 && Math.abs(wide.src.x - 480) < 1e-6 && wide.src.h === 1080)
  const wideLeft = c.fitViews(src, undefined, { bg: 'black', x: 1, y: 0.5, zoom: 2 }).front
  assert.ok(wideLeft.dst.w === 1080 && wideLeft.src.x === 0, 'pushed right, the picture shows its left half and still covers the width')
  const small = c.fitViews(src, undefined, { bg: 'black', x: 0, y: 0.5, zoom: 0.5 }).front
  assert.ok(small.dst.x === 0 && small.dst.w === 540 && small.dst.h === 304 && small.src.w === 1920)
  for (const v of [high, low, wide, wideLeft, small]) assert.ok([v.dst.x, v.dst.y, v.dst.w, v.dst.h].every((n) => n % 2 === 0), 'even pixels for the render')
  const kept = c.toClipperLayout({ kind: 'fit', fit: { bg: 'black', x: 0.3, y: 9, zoom: 99 } }).fit
  assert.deepStrictEqual(kept, { bg: 'black', x: 0.3, y: 1, zoom: 3 })
  checks++
  console.log('PASS screens')
}

// Rectangle retains source geometry, masks the uncropped picture and survives per-moment saves.
{
  const layout = c.withFitStyle(c.toClipperLayout(null), 'rectangle')
  const views = c.fitViews(src, undefined, layout.fit)
  assert.equal(layout.fit.bg, 'white')
  assert.equal(views.back, null)
  assert.equal(views.round.radius, 36)
  assert.equal(views.front.src.w, src.w)
  assert.equal(views.front.src.h, src.h)
  const { rect } = views.round
  assert.equal(c.rectangleAlpha(rect.x + .5, rect.y + .5, views.round), 0)
  assert.equal(c.rectangleAlpha(rect.x + rect.w / 2, rect.y + .5, views.round), 255)
  assert.equal(c.rectangleAlpha(rect.x + rect.w / 2, rect.y + rect.h / 2, { rect, radius: 0 }), 255)
  const enlarged = c.fitViews(src, undefined, { ...layout.fit, zoom: 3 })
  assert(enlarged.round.rect.x < 0)
  assert.equal(c.rectangleAlpha(.5, enlarged.front.dst.y + .5, enlarged.round), 255, 'clipping the source must not round a newly visible edge')
  assert.equal(c.fitViews(src, { w: 540, h: 960 }, layout.fit).round.radius, 18)
  const invalid = c.toClipperLayout({ ...layout, fit: { ...layout.fit, radius: 999 } })
  assert.equal(invalid.fit.radius, c.RECTANGLE_MAX_RADIUS)
  assert.deepEqual(c.withFitStyle(layout, 'rectangle'), layout)
  assert.equal(c.withFitStyle(layout, 'fit-black').fit.shape, undefined)
  assert.equal(c.withFitStyle(layout, 'fit').fit.bg, 'blur')
  const m = { id: 'rectangle', startMs: 0, endMs: 4000, title: '', hook: '', description: '', reason: '', score: 0 }
  const settings = c.clipperSettings({ clipper: { layout, moments: [m, { ...m, id: 'own', layout: c.toClipperLayout(null) }] } })
  const saved = c.clipperSettings({ clipper: JSON.parse(JSON.stringify(settings)) })
  assert.deepEqual(saved, settings)
  assert.equal(c.momentLayout(saved, saved.moments[0]).fit.shape, 'rectangle')
  assert.equal(c.momentLayout(saved, saved.moments[1]).kind, 'single')
  const key = c.momentRenderKey({}, saved, saved.moments[0], 'src')
  for (const patch of [{ radius: 0 }, { bg: 'black' }, { y: .7 }, { zoom: 1.2 }]) {
    const changed = { ...saved, layout: { ...layout, fit: { ...layout.fit, ...patch } } }
    assert.notEqual(c.momentRenderKey({}, changed, saved.moments[0], 'src'), key)
  }
  checks++
  console.log('PASS rectangle corners, clipping, backgrounds, persistence, inheritance and render invalidation')
}

// News quote hooks preserve editorial lines and stay inside the frame, including long words and extreme positions.
{
  const measure = (text, px) => Array.from(text).length * px * .62
  const text = 'Harumkan nama Indo\ndi YT Official Bang\nWindah live\nlaunching GTA VI'
  const layout = c.quoteHookLayout(text, 1, .58, measure)
  assert.deepEqual(layout.rows.map(r => r.text), text.toUpperCase().split('\n'))
  assert(layout.rows.every(r => r.box.x === layout.badge.x), 'all boxes share a left edge')
  assert(new Set(layout.rows.map(r => r.box.w)).size > 1, 'each line has its own width')
  for (const content of [text, 'W'.repeat(160), Array(80).fill('a').join('\n')]) {
    for (const y of [.04, .96]) {
      const fitted = c.quoteHookLayout(content, 1.6, y, measure)
      for (const box of [fitted.badge, ...fitted.rows.map(r => r.box)]) {
        assert(box.x >= 0 && box.y >= 0 && box.x + box.w <= 1080 && box.y + box.h <= 1920)
      }
    }
  }
  const m = { id: 'quote', startMs: 0, endMs: 4000, title: '', hook: text, description: '', reason: '', score: 0 }
  const s = c.clipperSettings({ clipper: { hook: { look: 'quote' }, moments: [m] } })
  assert.equal(s.hook.look, 'quote')
  assert.deepEqual(c.clipperSettings({ clipper: JSON.parse(JSON.stringify(s)) }), s)
  assert.equal(c.hookY(s, s.layout), .58)
  assert.equal(c.hookY({ ...s, hook: { ...s.hook, y: .3 } }, s.layout), .3)
  assert.equal(c.clipArea(s, s.moments[0]).top, 0, 'quote overlays the picture without reserving a title band')
  assert.notEqual(c.momentRenderKey({}, s, m, 'src'), c.momentRenderKey({}, { ...s, hook: { ...s.hook, look: 'light' } }, m, 'src'))
  assert(!('x' in s.hook), 'existing projects keep their alignment and render keys')
  for (const look of ['quote', 'light', 'dark', 'yellow']) {
    const hook = { ...s.hook, look }
    const before = c.floatingHookLayout(text, hook, .5, measure)
    for (const [x, y] of [[-10, -10], [10, 10], [.5, .5]]) {
      const position = c.moveHookBlock(before.bounds, x, y, look)
      const after = c.floatingHookLayout(text, { ...hook, x: position.x }, position.y, measure)
      assert(after.bounds.x >= 11.999 && after.bounds.y >= 11.999)
      assert(after.bounds.x + after.bounds.w <= 1068.001 && after.bounds.y + after.bounds.h <= 1908.001)
      assert(Math.abs((after.bounds.x + after.bounds.w / 2) / 1080 - position.x) < 1e-9)
      assert(Math.abs((after.bounds.y + after.bounds.h / 2) / 1920 - position.y) < 1e-9)
      assert.deepEqual(after.rows.map(r => r.text), before.rows.map(r => r.text), 'moving never reflows the text')
    }
  }
  const moved = { ...s, hook: { ...s.hook, x: .6, y: .4 } }
  assert.deepEqual(c.clipperSettings({ clipper: JSON.parse(JSON.stringify(moved)) }), moved)
  assert.notEqual(c.momentRenderKey({}, s, m, 'src'), c.momentRenderKey({}, moved, m, 'src'))
  assert.equal(c.clipperSettings({ clipper: { hook: { x: 99 } } }).hook.x, 1)
  assert.equal(c.clipperSettings({ clipper: { hook: { x: NaN } } }).hook.x, undefined)
  checks++
  console.log('PASS news quote wrapping, editorial lines, bounds, persistence and render invalidation')
}

// Voice focus binds cached audio to the source path, cut, model version and strength, never to a title or layout.
{
  const m = { id: 'voice', startMs: 2000, endMs: 6000, title: '', hook: '', description: '', reason: '', score: 0 }
  const s = c.clipperSettings({ clipper: { moments: [m] } })
  const key = c.momentRenderKey({}, s, m, 'source')
  const enabled = { ...m, voiceFocus: { strength: 'medium', enabled: true } }
  const disabled = { ...m, voiceFocus: { strength: 'strong', enabled: false } }
  assert.equal(c.momentRenderKey({}, s, disabled, 'source'), key, 'choosing original preserves existing renders')
  assert.notEqual(c.momentRenderKey({}, s, enabled, 'source'), key)
  const stored = c.clipperSettings({ clipper: { moments: [enabled] } })
  assert.deepEqual(c.clipperSettings({ clipper: JSON.parse(JSON.stringify(stored)) }), stored)
  assert.deepEqual(c.clipperSettings({ clipper: { moments: [{ ...m, voiceFocus: { strength: 'invalid', enabled: 'yes' } }] } }).moments[0].voiceFocus, { strength: 'medium', enabled: false })
  const focusKey = c.voiceFocusKey('clipper/a.mp4', m, 'medium')
  const audio = { id: 'audio', kind: 'audio', localPath: 'clipper/voice/a.wav', createdAt: 1, meta: { clipperVoiceFocusKey: focusKey } }
  assert.equal(c.voiceFocusAsset([audio], 'clipper/a.mp4', enabled), audio)
  assert.equal(c.voiceFocusAsset([{ ...audio, id: 'copied-audio' }], 'clipper/a.mp4', enabled).id, 'copied-audio', 'project copies reuse copied audio without asset-id remapping')
  assert.equal(c.voiceFocusAsset([audio], 'clipper/b.mp4', enabled), null)
  assert.equal(c.voiceFocusAsset([audio], 'clipper/a.mp4', { ...enabled, startMs: 2500 }), null)
  assert.equal(c.voiceFocusAsset([audio], 'clipper/a.mp4', { ...enabled, voiceFocus: { strength: 'strong', enabled: true } }), null)
  assert.equal(c.voiceFocusAsset([{ ...audio, kind: 'video' }], 'clipper/a.mp4', enabled), null)
  checks++
  console.log('PASS voice focus normalization, cache identity, stale cuts, project copies and render invalidation')
}

// layout from what the AI saw
{
  const cam = c.layoutFromBoxes({ scene: 'facecam', face: { x: 0.02, y: 0.03, w: 0.33, h: 0.3 }, content: null }, { w: 1280, h: 720 })
  assert.strictEqual(cam.kind, 'split')
  const camViews = c.panelViews(cam, { w: 1280, h: 720 })
  assert.ok(camViews[0].src.x >= 0.02 * 1280 - 1 && camViews[0].src.x + camViews[0].src.w <= 0.35 * 1280 + 1 && camViews[0].src.y >= 0.03 * 720 - 1 && camViews[0].src.y + camViews[0].src.h <= 0.33 * 720 + 1, 'the face screen stays inside the webcam box')
  assert.strictEqual(c.layoutFromBoxes({ scene: 'screen', face: null, content: null }, src).kind, 'fit')
  assert.strictEqual(c.layoutFromBoxes({ scene: 'person', face: { x: 0.6, y: 0.1, w: 0.2, h: 0.3 }, content: null }, src).kind, 'single')
  assert.strictEqual(c.layoutFromBoxes({ scene: 'facecam', face: null, content: null }, src).kind, 'single', 'a facecam without its box falls back to one screen')
  checks++
  console.log('PASS layout from what the AI saw')
}

// stored settings
{
  assert.strictEqual(c.clipperSettings({}), null)
  const fresh = c.clipperSettings({ clipper: {} })
  assert.ok(fresh.layout.kind === 'single' && fresh.hook.show && fresh.hook.y === null && fresh.subtitles.mode === 'original' && fresh.moments.length === 0 && fresh.banner === null)
  const dirty = c.clipperSettings({ clipper: { layout: { kind: 'x', splitAt: 9, panels: [{ zoom: 99 }] }, moments: [{ id: 'a', startMs: 0, endMs: 1000 }, { id: 'b', startMs: 5000, endMs: 400000, title: 5 }, { startMs: 0, endMs: 9000 }], hook: { y: 5, scale: 9 } } })
  assert.ok(dirty.layout.kind === 'single' && dirty.layout.splitAt === 0.8 && dirty.layout.panels[0].zoom === 6 && dirty.layout.panels[1].zoom === 1)
  assert.ok(dirty.moments.length === 1 && dirty.moments[0].id === 'b' && dirty.moments[0].endMs === 185000 && dirty.moments[0].title === '', 'bad moments are dropped, long ones cut to three minutes')
  assert.ok(dirty.hook.y === 0.96 && dirty.hook.scale === 1.6)
  // The hook and banner follow each clip's screens until the user places them.
  const splitSet = c.clipperSettings({ clipper: { layout: { kind: 'split', splitAt: 0.4 }, banner: { assetId: 'x' } } })
  assert.ok(Math.abs(c.hookY(splitSet, splitSet.layout) - 0.495) < 1e-9 && c.bannerY(splitSet, splitSet.layout) === 0.4)
  assert.ok(c.hookY(splitSet, c.toClipperLayout({ kind: 'fit' })) === 0.2 && c.bannerY(splitSet, c.toClipperLayout({ kind: 'fit' })) === 0.06)
  assert.ok(c.hookY({ ...splitSet, hook: { ...splitSet.hook, y: 0.7 } }, splitSet.layout) === 0.7)
  checks++
  console.log('PASS stored settings')
}

// words, translation and the render key
{
  const m = { id: 'm', startMs: 2000, endMs: 6000, title: '', hook: 'H', description: '', reason: '', score: 0 }
  const inside = c.momentWords([{ text: 'a', start: 1, end: 1.4 }, { text: 'b', start: 2.1, end: 2.5 }, { text: 'c', start: 5.8, end: 6.4 }, { text: 'd', start: 6, end: 6.3 }], m)
  assert.deepStrictEqual(inside.map((w) => w.text), ['b', 'c'])
  assert.ok(Math.abs(inside[0].start - 0.1) < 1e-9 && inside[1].end <= 4, 'times are from the cut and never run past it')
  const tr = [{ start: 0, end: 1, text: 'satu' }, { start: 1.2, end: 2, text: 'dua' }, { start: 5, end: 6, text: 'tiga' }]
  assert.strictEqual(c.translationAt(tr, 0.5).text, 'satu')
  assert.strictEqual(c.translationAt(tr, 1.1).text, 'satu', 'a line holds through a short pause')
  assert.strictEqual(c.translationAt(tr, 3), null, 'and leaves during a long one')
  const base = c.clipperSettings({ clipper: { moments: [m] } })
  const key = c.momentRenderKey({ captionStyle: 'tebal' }, base, base.moments[0], 'src')
  assert.strictEqual(key, c.momentRenderKey({ captionStyle: 'tebal' }, c.clipperSettings({ clipper: JSON.parse(JSON.stringify(base)) }), base.moments[0], 'src'), 'the key survives a save and reload')
  assert.notStrictEqual(key, c.momentRenderKey({ captionStyle: 'tebal' }, base, { ...base.moments[0], endMs: 6100 }, 'src'))
  assert.notStrictEqual(key, c.momentRenderKey({ captionStyle: 'karaoke' }, base, base.moments[0], 'src'))
  assert.strictEqual(key, c.momentRenderKey({ captionStyle: 'tebal' }, base, { ...base.moments[0], title: 'Judul lain', description: 'x' }, 'src'), 'title and caption do not change the picture')
  const noSubs = c.clipperSettings({ clipper: { moments: [m], subtitles: { show: false } } })
  assert.strictEqual(c.momentRenderKey({ captionStyle: 'tebal' }, noSubs, m, 'src'), c.momentRenderKey({ captionStyle: 'karaoke' }, noSubs, m, 'src'), 'hidden subtitles do not make a clip stale')
  const block = c.translationBlock('satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas', (text, px) => text.length * px * 0.55, { w: 1080, h: 1920 }, 0.8)
  assert.ok(block.lines.length >= 2 && Math.abs(block.top - (0.8 * 1920 - block.lineH / 2)) < 1e-6, 'further rows go below the first')
  assert.strictEqual(c.clipFileName(0, 'Dia: "KAGET?" / lalu...'), '01 Dia KAGET lalu')
  checks++
  console.log('PASS words, translation and the render key')
}

// a screen that follows a face
{
  // A 9:16 screen at full height on a 16:9 source, placed in the middle.
  const view = { x: 0.5, y: 0.5, w: 0.3164, h: 1 }
  const face = (cx, w = 0.1, score = 0.9, cy = 0.4) => ({ x: cx - w / 2, y: cy - w * 0.8, w, h: w * 1.6, score })
  const every = (seconds, faces) => Array.from({ length: seconds * c.TRACK_FPS }, (_, i) => ({ t: i / c.TRACK_FPS, faces: faces(i / c.TRACK_FPS, i) }))

  const still = c.buildTrack(every(10, (_t, i) => [face(0.3 + (i % 2) * 0.004)]), view)
  assert.ok(still.ramps.length === 0 && Math.abs(still.x0 - 0.3) < 0.01 && still.y0 === 0.5 && still.found === still.samples, 'a face that only trembles never moves the camera, which starts on it')

  const walk = c.buildTrack(every(10, (t) => [face(t < 4 ? 0.3 : t < 6 ? 0.3 + (t - 4) * 0.2 : 0.7)]), view)
  assert.ok(walk.ramps.length >= 1 && walk.ramps.length <= 3, 'a walk across the picture takes a few moves, not one per frame')
  assert.ok(Math.abs(c.trackAt(walk, 3).x - 0.3) < 0.01 && Math.abs(c.trackAt(walk, 10).x - 0.7) < view.w * 0.2, 'the camera waits, then ends on the face')
  assert.ok(walk.ramps[0].at >= 4 && walk.ramps[0].at <= 5, 'it starts moving when the face leaves the middle')
  for (let t = 0; t <= 10; t += 0.1) assert.ok(Math.abs(c.trackAt(walk, t).x - (t < 4 ? 0.3 : t < 6 ? 0.3 + (t - 4) * 0.2 : 0.7)) < view.w * 0.5, 'the face never leaves the screen on the way')

  const edge = c.buildTrack(every(4, () => [face(0.02)]), view)
  assert.ok(Math.abs(edge.x0 - view.w / 2) < 1e-4, 'the camera stops where the picture ends')

  const glitch = c.buildTrack(every(6, (t) => (Math.abs(t - 2) < 0.01 ? [face(0.8)] : [face(0.3)])), view)
  assert.strictEqual(glitch.ramps.length, 0, 'one odd detection far away is not followed')

  const weak = c.buildTrack(every(4, () => [face(0.8, 0.1, 0.55)]), view)
  assert.ok(weak.found === 0 && weak.ramps.length === 0 && weak.x0 === 0.5, 'a doubtful detection is no face: the screen stays as placed')

  // Two people: the one inside the placed screen is followed, though the other is larger.
  const placed = { ...view, x: 0.3 }
  const pair = c.buildTrack(every(6, () => [face(0.75, 0.2), face(0.3, 0.08)]), placed)
  assert.ok(Math.abs(pair.x0 - 0.3) < 0.01 && pair.ramps.length === 0)
  const other = c.buildTrack(every(6, () => [face(0.75, 0.2), face(0.3, 0.08)]), { ...view, x: 0.75 })
  assert.ok(Math.abs(other.x0 - 0.75) < 0.01)

  // Something the detector takes for a face flickers inside the placed screen while a real face stays outside it:
  // the camera starts on the face that stays, not on the flicker.
  const flicker = c.buildTrack(every(8, (t, i) => (i < 4 && i % 2 === 0 ? [face(0.22, 0.1), face(0.48, 0.07, 0.75)] : [face(0.22, 0.1)])), view)
  assert.ok(Math.abs(flicker.x0 - 0.22) < 0.01 && flicker.ramps.length === 0, 'a flicker inside the screen loses to a face that stays')
  // A face that only walks in after a second is still found and followed.
  const late = c.buildTrack(every(8, (t) => (t < 1.4 ? [] : [face(0.7)])), view)
  assert.ok(late.x0 === 0.5 && late.ramps.length === 1 && Math.abs(c.trackAt(late, 7).x - 0.7) < 0.02, 'a face that arrives late is followed from the placed spot')

  // The face is gone for a while and comes back far away: the camera holds, then cuts instead of panning.
  const cut = c.buildTrack(every(9, (t) => (t < 2 ? [face(0.3)] : t < 5 ? [] : [face(0.72)])), view)
  assert.ok(cut.ramps.length === 1 && cut.ramps[0].len < 0.2 && Math.abs(cut.ramps[0].at - 5) < 0.01, 'a far jump is a cut at the moment the face reappears')
  assert.ok(Math.abs(c.trackAt(cut, 4.9).x - 0.3) < 0.01 && Math.abs(c.trackAt(cut, 6).x - 0.72) < 0.02)
  assert.ok(cut.found < cut.samples)

  // The path eases in and out, and is a plain sum the render can write as an expression.
  const one = { x0: 0.4, y0: 0.5, ramps: [{ at: 1, len: 1, dx: 0.2, dy: -0.1 }] }
  assert.deepStrictEqual(c.trackAt(one, 0.5), { x: 0.4, y: 0.5 })
  assert.ok(Math.abs(c.trackAt(one, 1.5).x - 0.5) < 1e-9 && Math.abs(c.trackAt(one, 1.5).y - 0.45) < 1e-9 && Math.abs(c.trackAt(one, 1.25).x - (0.4 + 0.2 * 0.15625)) < 1e-9)
  assert.ok(Math.abs(c.trackAt(one, 9).x - 0.6) < 1e-9)

  // Which screen follows, and when a stored path still counts.
  assert.strictEqual(c.followPanel(c.toClipperLayout({ kind: 'single' })), null)
  assert.strictEqual(c.followPanel(c.toClipperLayout({ kind: 'single', follow: 1 })), 0, 'one screen: that screen')
  assert.strictEqual(c.followPanel(c.toClipperLayout({ kind: 'split', follow: 1 })), 1)
  assert.strictEqual(c.followPanel(c.toClipperLayout({ kind: 'fit', follow: 0 })), null, 'the whole picture has nothing to follow with')
  assert.ok(!('follow' in c.toClipperLayout({ kind: 'single', follow: 7 })), 'a layout that follows nothing is stored as before')
  const moment = { id: 'm', startMs: 1000, endMs: 21000, title: '', hook: '', description: '', reason: '', score: 0 }
  const layout = c.toClipperLayout({ kind: 'single', follow: 0 })
  // A source edited from several cameras: the face sits elsewhere in each shot, and the cut times are known.
  const shots = every(9, (t) => [face(t < 3 ? 0.3 : t < 6 ? 0.7 : 0.34)])
  const multi = c.buildTrack(shots, view, [3, 6])
  assert.deepStrictEqual(multi.cuts, [3, 6])
  assert.strictEqual(multi.ramps.length, 2, 'one jump per cut and nothing else')
  assert.ok(multi.ramps.every((r) => r.len < 1 / c.CLIPPER_FPS), 'a jump is over within a frame')
  const frame = 1 / c.CLIPPER_FPS
  assert.ok(Math.abs(c.trackAt(multi, 3 - frame).x - 0.3) < 1e-6 && Math.abs(c.trackAt(multi, 3).x - 0.7) < 1e-6, 'the last frame of a shot is framed for it, the first frame of the next for the next')
  assert.ok(Math.abs(c.trackAt(multi, 6 - frame).x - 0.7) < 1e-6 && Math.abs(c.trackAt(multi, 6).x - 0.34) < 1e-6)
  assert.strictEqual(c.buildTrack(shots, view).cuts, undefined, 'without cut times the path is built from the faces alone')
  // A face walking off just before a cut: the move may not run on into the next shot.
  const walkOff = c.buildTrack(every(8, (t) => [face(t < 3.4 ? 0.3 : t < 4 ? 0.3 + (t - 3.4) * 0.5 : 0.7)]), view, [4])
  for (const r of walkOff.ramps) assert.ok(r.at >= 4 - frame || r.at + r.len <= 4, 'no move crosses a cut')
  assert.ok(Math.abs(c.trackAt(walkOff, 4).x - 0.7) < 1e-6)
  // A shot without a face keeps the camera where it stood.
  const empty = c.buildTrack(every(6, (t) => (t < 3 ? [face(0.3)] : [])), view, [3])
  assert.ok(empty.ramps.length === 0 && Math.abs(c.trackAt(empty, 5).x - 0.3) < 1e-6)
  // A stored path keeps its cuts.
  assert.deepStrictEqual(c.clipperSettings({ clipper: { moments: [{ ...{ id: 'm', startMs: 0, endMs: 20000 }, track: { key: 'k', ...multi } }] } }).moments[0].track.cuts, [3, 6])

  // The flash at the cuts: off by default, brightest on the cut, gone soon after, and the same number in FFmpeg's terms.
  const withFlash = { cutFlash: true }
  assert.deepStrictEqual(c.flashCuts({}, { cuts: [3] }), [])
  assert.deepStrictEqual(c.flashCuts(withFlash, { cuts: [3, 6] }), [3, 6])
  assert.deepStrictEqual(c.flashCuts(withFlash, null), [])
  assert.strictEqual(c.cutFlashAt([3, 6], 1), 0)
  assert.ok(Math.abs(c.cutFlashAt([3, 6], 3) - c.CUT_FLASH.peak) < 1e-9 && c.cutFlashAt([3, 6], 3 + c.CUT_FLASH.tail) === 0 && c.cutFlashAt([3, 6], 3 - c.CUT_FLASH.lead / 2) > 0)
  const ffmpeg = (expr, T) => Function('T', 'gte', 'lt', 'pow', 'min', `return ${expr}`)(T, (a, b) => +(a >= b), (a, b) => +(a < b), Math.pow, Math.min)
  for (let t = 2.8; t < 6.5; t += 1 / 30) assert.ok(Math.abs(ffmpeg(c.cutFlashExpr([3, 6]), t) - c.cutFlashAt([3, 6], t)) < 1e-9, 'the render flashes as the preview does')
  assert.strictEqual(c.clipperSettings({ clipper: { cutFlash: true } }).cutFlash, true)
  assert.strictEqual(c.clipperSettings({ clipper: {} }).cutFlash, undefined)

  const key = c.trackKey('src', moment, layout)
  const withTrack = c.clipperSettings({ clipper: { layout, moments: [{ ...moment, track: { key, ...walk } }] } })
  assert.ok(c.activeTrack(withTrack, withTrack.moments[0], 'src'), 'a path tracked for this cut and these screens is used')
  assert.strictEqual(c.activeTrack(withTrack, { ...withTrack.moments[0], endMs: 22000 }, 'src'), null, 'a moved cut makes it stale')
  assert.strictEqual(c.activeTrack(withTrack, withTrack.moments[0], 'other'), null)
  assert.strictEqual(c.activeTrack({ ...withTrack, layout: c.toClipperLayout({ kind: 'single', follow: 0, panels: [{ x: 0.5, y: 0.5, zoom: 2 }] }) }, withTrack.moments[0], 'src'), null, 'another zoom makes it stale')
  assert.strictEqual(c.activeTrack({ ...withTrack, layout: c.toClipperLayout({ kind: 'single' }) }, withTrack.moments[0], 'src'), null, 'a screen that no longer follows ignores it')
  // The followed screen is cut where the camera stands; the other stays as placed.
  const twoScreens = c.toClipperLayout({ kind: 'split', follow: 0 })
  const moved = c.panelViews(twoScreens, src, undefined, { panel: 0, x: 0.2, y: 0.5 })
  const placedViews = c.panelViews(twoScreens, src)
  assert.ok(moved[0].src.x < placedViews[0].src.x && moved[1].src.x === placedViews[1].src.x)
  // A clip rendered before this existed keeps its key; a tracked path changes it.
  const plain = c.clipperSettings({ clipper: { moments: [moment] } })
  const before = c.momentRenderKey({}, plain, plain.moments[0], 'src')
  assert.strictEqual(before, c.momentRenderKey({}, c.clipperSettings({ clipper: { layout: c.toClipperLayout({ kind: 'single' }), moments: [moment] } }), moment, 'src'))
  assert.notStrictEqual(c.momentRenderKey({}, withTrack, withTrack.moments[0], 'src'), c.momentRenderKey({}, withTrack, { ...withTrack.moments[0], track: { key, ...still } }, 'src'))
  const view2 = c.followView(c.toClipperLayout({ kind: 'single', follow: 0 }), src)
  assert.ok(Math.abs(view2.w - 607.5 / 1920) < 1e-9 && view2.h === 1 && view2.x === 0.5)
  checks++
  console.log('PASS a screen that follows a face')
}

// small screen over the main picture, the title bar and zooms
{
  const F = c.CLIPPER_FRAME
  const pip = c.toClipperLayout({ kind: 'pip' })
  const [whole, small] = c.panelFrames(pip)
  assert.deepStrictEqual(whole, { x: 0, y: 0, w: F.w, h: F.h })
  assert.ok(small.w % 2 === 0 && small.h % 2 === 0 && small.x >= 0 && small.y >= 0 && small.x + small.w <= F.w && small.y + small.h <= F.h, 'the small screen has even sides and stays in the frame')
  assert.ok(small.x + small.w / 2 > F.w / 2 && small.y + small.h / 2 > F.h / 2, 'it starts in the bottom right corner')
  // During a zoom it grows from the corner it sits in: that corner stays put.
  const big = c.panelFrames(pip, F, 2)[1]
  assert.ok(big.w > small.w * 1.5 && big.h > small.h * 1.5 && big.x + big.w <= F.w && big.y + big.h <= F.h)
  assert.ok(Math.abs(big.x + big.w - (small.x + small.w)) <= 2 && Math.abs(big.y + big.h - (small.y + small.h)) <= 2, 'the near corner does not move')
  const left = c.panelFrames(c.toClipperLayout({ kind: 'pip', pip: { x: 0.2, y: 0.2, w: 0.3, aspect: 1 } }))[1]
  const leftBig = c.panelFrames(c.toClipperLayout({ kind: 'pip', pip: { x: 0.2, y: 0.2, w: 0.3, aspect: 1 } }), F, 2)[1]
  assert.ok(Math.abs(leftBig.x - left.x) <= 2 && Math.abs(leftBig.y - left.y) <= 2 && leftBig.w > left.w, 'a box in the top left grows to the right and down')
  assert.ok(c.panelFrames(pip, F, 50)[1].w <= F.w, 'a zoom never makes it wider than the frame')
  // Two screens have the face on top; as a small-screen clip the face is the box and the content the picture behind.
  const faceTop = c.toClipperLayout({ kind: 'split', follow: 0, panels: [{ x: 0.1, y: 0.2, zoom: 3 }, { x: 0.6, y: 0.5, zoom: 1 }] })
  const boxed = c.withLayoutKind(faceTop, 'pip')
  assert.ok(boxed.kind === 'pip' && boxed.panels[1].zoom === 3 && boxed.panels[0].x === 0.6 && boxed.follow === 1, 'the face and its camera move to the box')
  assert.deepStrictEqual(c.withLayoutKind(boxed, 'split').panels, faceTop.panels)
  assert.strictEqual(c.withLayoutKind(boxed, 'split').follow, 0)
  assert.deepStrictEqual(c.withLayoutKind(faceTop, 'single').panels, faceTop.panels, 'other shapes keep the screens as they are')
  // Old layouts keep their stored shape: the pip box is only written for pip clips.
  assert.strictEqual(c.toClipperLayout({ kind: 'split' }).pip, undefined)

  // The title bar takes the top of the frame and the screens are laid out under it.
  const bar = c.clipperSettings({ clipper: { hook: { show: true, look: 'bar' } } })
  const area = c.clipArea(bar, { hook: 'Judul klip' })
  assert.ok(area.top > 0 && area.top % 2 === 0 && area.size.h === F.h - area.top && area.size.w === F.w)
  assert.deepStrictEqual(c.clipArea(bar, { hook: '  ' }), { top: 0, size: F }, 'no text, no bar')
  assert.deepStrictEqual(c.clipArea(c.clipperSettings({ clipper: {} }), { hook: 'Judul' }), { top: 0, size: F }, 'other hook looks leave the frame whole')
  const under = c.panelFrames(c.toClipperLayout({ kind: 'split' }), area.size)
  assert.ok(under[0].h + under[1].h === area.size.h && under[0].h % 2 === 0)

  // Zooms: a stretch of the clip where the picture is closer, or the small screen bigger.
  const zooms = [{ id: 'a', at: 4, len: 2 }, { id: 'b', at: 10, len: 1.5 }]
  assert.ok(!c.zoomAt(zooms, 3.99) && c.zoomAt(zooms, 4) && c.zoomAt(zooms, 5.99) && !c.zoomAt(zooms, 6) && c.zoomAt(zooms, 11) && !c.zoomAt(undefined, 4))
  const zoom = { punch: 1.5, pip: 2 }
  const single = c.toClipperLayout({ kind: 'single' })
  const near = c.panelViews(single, src, F, null, zoom)[0]
  const far = c.panelViews(single, src)[0]
  assert.ok(Math.abs(near.src.w - far.src.w / 1.5) < 1e-6 && near.dst.w === far.dst.w, 'a single screen jumps closer by the set amount')
  const split = c.toClipperLayout({ kind: 'split', follow: 1 })
  const splitNear = c.panelViews(split, src, F, null, zoom)
  const splitFar = c.panelViews(split, src)
  assert.ok(splitNear[0].src.w === splitFar[0].src.w && splitNear[1].src.w < splitFar[1].src.w, 'in two screens only the followed one zooms')
  assert.strictEqual(c.punchPanel(pip), null)
  const pipNear = c.panelViews(pip, src, F, null, zoom)
  const pipFar = c.panelViews(pip, src)
  assert.ok(pipNear[1].dst.w > pipFar[1].dst.w && Math.abs(pipNear[1].src.w - pipFar[1].src.w) < 1e-6 && pipNear[0].src.w === pipFar[0].src.w, 'a pip zoom grows the box and shows the same piece of the source')

  // Stored zooms are kept inside the clip, in order; a clip without any keeps its old stored shape and render key.
  const moment = { id: 'm', startMs: 0, endMs: 20000, title: 't', hook: 'h', description: '', reason: '', score: 50 }
  const stored = c.clipperSettings({ clipper: { moments: [{ ...moment, zooms: [{ id: 'z2', at: 15, len: 30 }, { id: 'z1', at: 2, len: 1 }, { at: 99, len: 1 }, 'x'] }] } }).moments[0]
  assert.deepStrictEqual(stored.zooms.map((z) => z.id), ['z1', 'z2'])
  assert.ok(stored.zooms[1].at + stored.zooms[1].len <= 20 + 1e-9, 'a zoom ends with the clip')
  const plain = c.clipperSettings({ clipper: { moments: [moment] } })
  assert.ok(!('zooms' in plain.moments[0]) && !('sounds' in plain.moments[0]) && !('musicStart' in plain.moments[0]))
  const key = c.momentRenderKey({}, plain, plain.moments[0], 'src')
  const zoomed = { ...plain.moments[0], zooms: [{ id: 'a', at: 2, len: 1 }] }
  assert.notStrictEqual(c.momentRenderKey({}, plain, zoomed, 'src'), key)
  assert.notStrictEqual(c.momentRenderKey({}, { ...plain, zoom: { punch: 2, pip: 2 } }, zoomed, 'src'), c.momentRenderKey({}, plain, zoomed, 'src'), 'the zoom amount is part of a zoomed clip')
  assert.strictEqual(c.momentRenderKey({}, { ...plain, zoom: { punch: 2, pip: 2 } }, plain.moments[0], 'src'), key, 'and not of a clip without zooms')
  checks++
  console.log('PASS small screen over the main picture, the title bar and zooms')
}

// music and sound effects
{
  const moment = { id: 'm', startMs: 0, endMs: 30000, title: 't', hook: 'h', description: '', reason: '', score: 50 }
  // The envelope: silent before the music enters, fades in, full, away around a silence cue, fades out at the end.
  const m = { musicStart: 3, sounds: [{ id: 's', kind: 'silence', at: 12, why: '' }, { id: 'p', kind: 'pop', at: 5, why: '' }] }
  assert.strictEqual(c.musicGainAt(m, 30, 1), 0)
  assert.ok(Math.abs(c.musicGainAt(m, 30, 3.5) - 0.5) < 1e-9)
  assert.strictEqual(c.musicGainAt(m, 30, 6), 1)
  assert.strictEqual(c.musicGainAt(m, 30, 11.9), 0, 'the music is gone before the word of a silence cue')
  assert.strictEqual(c.musicGainAt(m, 30, 13), 0)
  assert.strictEqual(c.musicGainAt(m, 30, 14), 1)
  assert.ok(Math.abs(c.musicGainAt(m, 30, 29.4) - 0.5) < 1e-9)
  assert.strictEqual(c.musicGainAt({}, 30, 0), 1, 'music from the first frame starts at full volume')
  // The render's expression is the same formula: evaluated the way FFmpeg does, it matches at every instant.
  const expr = c.musicGainExpr(m, 30)
  const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
  const run = new Function('t', 'clip', 'min', 'return ' + expr)
  for (let t = 0; t <= 30; t += 0.05) assert.ok(Math.abs(run(t, clip, Math.min) - c.musicGainAt(m, 30, t)) < 1e-6, 'expression and function differ at ' + t)
  assert.ok(!/[^0-9a-z.()*+\-\/,]/.test(expr), 'the expression holds nothing a filter graph would misread')

  // Levels: an effect has its own level, moved by the project's effects volume.
  assert.strictEqual(c.soundDb('impact', 3) - c.soundDb('impact', 0), 3)
  assert.ok(c.CLIPPER_SOUNDS.some((s) => s.id === 'silence') && c.CLIPPER_SOUNDS.every((s) => s.label && s.use))
  // The preview keeps the render's balance: quiet speech (the render lifts it) turns music and effects down instead.
  const quiet = c.previewLevels(-24)
  assert.ok(quiet.speech === 1 && Math.abs(quiet.others - 10 ** (-10 / 20)) < 1e-9)
  const loud = c.previewLevels(-8)
  assert.ok(loud.others === 1 && Math.abs(loud.speech - 10 ** (-6 / 20)) < 1e-9)
  assert.deepStrictEqual(c.previewLevels(null), { speech: 1, others: 1 })

  // Stored effects: known kinds only, inside the clip, in order.
  const stored = c.clipperSettings({ clipper: { sfxDb: 99, moments: [{ ...moment, musicStart: 4.26, sounds: [{ id: 'b', kind: 'riser', at: 20, why: 'x' }, { id: 'a', kind: 'pop', at: 3 }, { id: 'c', kind: 'laser', at: 5 }, { id: 'd', kind: 'pop', at: 400 }] }] } })
  assert.deepStrictEqual(stored.moments[0].sounds.map((s) => s.id), ['a', 'b'])
  assert.ok(stored.sfxDb <= 12 && stored.moments[0].musicStart > 4 && stored.moments[0].musicStart < 4.5)
  // Sounds and music are part of what a rendered clip looks like to "is it up to date".
  const plain = c.clipperSettings({ clipper: { moments: [moment] } })
  const key = c.momentRenderKey({}, plain, plain.moments[0], 'src')
  assert.notStrictEqual(c.momentRenderKey({}, plain, { ...plain.moments[0], sounds: [{ id: 'a', kind: 'pop', at: 3, why: '' }] }, 'src'), key)
  const withMusic = c.momentRenderKey({ musicAssetId: 'song', musicVolumeDb: -20 }, plain, plain.moments[0], 'src')
  assert.notStrictEqual(withMusic, key)
  assert.notStrictEqual(c.momentRenderKey({ musicAssetId: 'song', musicVolumeDb: -14 }, plain, plain.moments[0], 'src'), withMusic)
  assert.notStrictEqual(c.momentRenderKey({ musicAssetId: 'song', musicVolumeDb: -20 }, plain, { ...plain.moments[0], musicStart: 3 }, 'src'), withMusic)
  assert.strictEqual(c.momentRenderKey({ musicVolumeDb: -14 }, plain, plain.moments[0], 'src'), key, 'the music volume means nothing without music')
  checks++
  console.log('PASS music and sound effects')
}

fs.rmSync(work, { recursive: true, force: true })
console.log('Clipper: ' + checks + ' pemeriksaan lolos')
