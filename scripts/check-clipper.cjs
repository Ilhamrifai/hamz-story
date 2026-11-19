// Offline checks of the Clipper rules shared by the preview and the render (src/shared/clipper.ts): word times from
// YouTube captions, cuts from transcript lines, screens and crops, stored settings, the render key and the camera path
// of a screen that follows a face. No accounts, user files or network.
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
  checks++
  console.log('PASS screens')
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

fs.rmSync(work, { recursive: true, force: true })
console.log('Clipper: ' + checks + ' pemeriksaan lolos')
