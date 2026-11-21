// Offline behavioural checks for source-wide category search; the LLM is replaced, the search pipeline is real.
const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
async function main() {
  const build = await esbuild.build({
    stdin: { contents: `export * from './src/shared/clipperSearch'; export {clipperSettings,momentRenderKey} from './src/shared/clipper'; export {searchSourceMoments} from './src/main/clipperMomentSearch'`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', tsconfig: path.join(root, 'tsconfig.node.json'),
    plugins: [{ name: 'offline-llm', setup(b) {
      b.onResolve({ filter: /services\/llm$/ }, () => ({ path: 'fixture-llm', namespace: 'fixture' }))
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export const generateJson = (request) => globalThis.__momentAnswer(request)', loader: 'js' }))
    } }]
  })
  const moduleFixture = { exports: {} }
  new Function('module', 'exports', 'require', build.outputFiles[0].text)(moduleFixture, moduleFixture.exports, require)
  const c = moduleFixture.exports
  let options = c.momentSearchOptions(null)
  assert.deepEqual(options, { kinds: ['auto'], visual: false })
  options = c.toggleMomentKind(options, 'funny')
  options = c.toggleMomentKind(options, 'new_vehicle')
  assert.deepEqual(options.kinds, ['funny', 'new_vehicle'])
  assert(c.matchesMomentKinds(['new_vehicle'], options))
  assert(!c.matchesMomentKinds(['new_weapon'], options))
  assert.deepEqual(c.toggleMomentKind(options, 'auto').kinds, ['auto'])
  assert.deepEqual(c.toggleMomentKind(c.momentSearchOptions({ kinds: ['viral'] }), 'viral').kinds, ['auto'])
  assert.deepEqual(c.momentSearchOptions({ kinds: ['unknown', 'new_weapon', 'new_weapon'], visual: true }), { kinds: ['new_weapon'], visual: true })

  const lines = Array.from({ length: 1500 }, (_, i) => ({ start: i * 4, end: i * 4 + 3.5, text: `Baris ${i + 1}: pembahasan sumber lengkap.` }))
  lines[10].text = 'Senjata emas saya hilang, nanti pengen cari mobil baru.'
  lines[20].text = 'Misi selesai! Berhasil akhirnya setelah tiga kali gagal.'
  lines[800].text = 'Akhirnya mobil merah baru terbuka! Sekarang saya coba pertama kali.'
  lines[900].text = 'Dapat mobil biru baru, ayo langsung coba.'
  lines[1100].text = 'Baru menemukan motor hijau, ini percobaan pertama saya.'
  const parts = c.momentSearchParts(lines)
  assert.equal(parts.length, 3)
  const seen = new Set(parts.flatMap(p => p.lines.map((_, i) => p.from + i)))
  assert.equal(seen.size, lines.length)
  assert(parts[1].from < 700, 'requests overlap so boundary context survives')
  assert.equal(c.completeMomentCut(lines, 0, 20, 6000), null, 'a too-long payoff is rejected, never silently trimmed')
  const cut = c.completeMomentCut(lines, 10, 14, 6000)
  assert(cut.startMs <= lines[10].start * 1000 && cut.endMs >= lines[14].end * 1000)
  assert(cut.startMs >= lines[9].end * 1000 && cut.endMs <= lines[15].start * 1000)
  const shortCut = c.completeMomentCut(lines, 10, 11, 6000)
  assert(shortCut.startMs < lines[10].start * 1000 && shortCut.endMs < lines[12].start * 1000, 'extra context precedes the event, so the clip still ends on its payoff')
  const speech = Array.from({ length: 8 }, (_, i) => ({ start: i * 3, end: i * 3 + 2.9, text: i === 3 || i === 7 ? 'akhir kalimat.' : 'ucapan yang masih berlanjut' }))
  const sentenceCut = c.completeMomentCut(speech, 5, 6, 24)
  assert(sentenceCut.startMs <= speech[4].start * 1000 && sentenceCut.endMs >= speech[7].end * 1000, 'word-limit rows are expanded to natural sentence boundaries')
  const unpunctuated = lines.map(l => ({ ...l, text: 'continuous site captions without punctuation' }))
  assert(c.completeMomentCut(unpunctuated, 100, 104, 6000), 'missing site punctuation must not expand a valid clip into an hours-long sentence')

  const requests = [], frameTimes = []
  let discovery = 0, verifyMode = 'accept'
  const candidate = (globalLine, partFrom, category, extras = {}) => {
    const n = globalLine - partFrom + 1
    return { first: n - 1, last: n + 3, eventLine: n, payoffLine: n + 2, eventKey: `incident-${globalLine}`, title: `Kejadian ${globalLine}`, hook: 'KEJUTAN baru 😮', description: 'Hasil dan reaksi.', categories: [category], evidenceSource: 'transcript', evidenceLine: n, evidenceQuote: lines[globalLine].text, reason: `Kejadian ${globalLine} memperlihatkan hasil mengejutkan yang langsung disambut reaksi pemain.`, score: 90, ...extras }
  }
  globalThis.__momentAnswer = async r => {
    requests.push(r)
    assert(r.system.includes('Selected kinds:'))
    assert(r.system.includes('NOT evidence') || r.system.includes('NOT evidence of'))
    if (r.name === 'clipper_moments') {
      const p = parts[discovery++ % parts.length]
      const hits = []
      if (p.from === 0) {
        hits.push(candidate(20, 0, 'achievement'))
        hits.push(candidate(10, 0, 'new_weapon')) // discussion/loss: must be rejected by the independent ranker
        hits.push(candidate(30, 0, 'new_vehicle', { evidenceQuote: 'This was never spoken' }))
        hits.push(candidate(40, 0, 'new_vehicle', { last: 99, payoffLine: 98 })) // payoff would be lost by duration trimming
        hits.push(candidate(50, 0, 'new_vehicle', { first: -99 }))
      }
      for (const n of [800, 900, 1100]) if (n >= p.from && n < p.from + p.lines.length) hits.push(candidate(n, p.from, 'new_vehicle'))
      if (p.from < 800 && p.from + p.lines.length > 800) hits.push(candidate(800, p.from, 'new_vehicle', { title: 'Alternate cut of same event', score: 89 }))
      return { moments: hits }
    }
    if (r.name === 'clipper_moments_rank') {
      const pool = JSON.parse(r.prompt)
      assert(pool.every(p => p.evidence && p.transcript), 'independent ranker gets actual contextual evidence')
      return { ids: [...pool.filter(p => !p.evidence.includes('saya hilang')).map(p => p.id), 'invented-id'] }
    }
    assert.equal(r.name, 'clipper_moment_verify')
    assert(r.images.length >= 3)
    const { candidate: m, transcript } = JSON.parse(r.prompt)
    return { confirmed: verifyMode === 'accept', categories: m.categories, evidenceSource: 'transcript', evidenceLine: transcript[1].line, evidenceQuote: transcript[1].text, reason: 'Mobil baru terbuka dan reaksi pertama pemain memberi payoff yang jelas.', score: 94 }
  }
  const input = { lines, durationSec: 6000, count: 8, audience: 'Indonesian', title: 'Video source', options: { kinds: ['new_vehicle'], visual: false },
    frames: async times => { frameTimes.push(times); return times.map(t => ({ label: `Frame ${t}`, mimeType: 'image/jpeg', data: '/9j/AA==' })) }, progress: () => {} }
  let result = await c.searchSourceMoments(input)
  assert.equal(discovery, 3, 'every source part is searched, including after the first 8 old clips')
  assert.equal(result.moments.length, 3)
  assert(result.moments.every(m => m.startMs > 3_000_000 && m.categories.includes('new_vehicle')))
  assert(result.summary.includes('3 dari 8'))
  assert.equal(frameTimes.length, 0, 'text mode sends no source frames')
  result = await c.searchSourceMoments({ ...input, options: { kinds: ['achievement', 'new_vehicle'], visual: false } })
  assert.equal(result.moments.length, 4, 'multi selection is OR')
  result = await c.searchSourceMoments({ ...input, options: { kinds: ['auto'], visual: false } })
  assert.equal(result.moments.length, 4, 'auto considers every supported category, independently checking the loss claim')
  result = await c.searchSourceMoments({ ...input, options: { kinds: ['new_weapon'], visual: false } })
  assert.equal(result.moments.length, 0, 'discussing a loss does not force a new-weapon result')
  assert(result.summary.includes('0 dari 8'))
  result = await c.searchSourceMoments({ ...input, options: { kinds: ['new_vehicle'], visual: true } })
  assert.equal(result.moments.length, 3)
  assert(frameTimes.some(t => t.length === 8) && frameTimes.some(t => t.length <= 5), 'visual mode scans across source parts and checks individual events')
  verifyMode = 'reject'
  result = await c.searchSourceMoments({ ...input, options: { kinds: ['new_vehicle'], visual: true } })
  assert.equal(result.moments.length, 0, 'insufficient visual evidence is not forced into the quota')
  const s = c.clipperSettings({ clipper: { moments: [], momentSearch: options } })
  assert.deepEqual(c.clipperSettings({ clipper: JSON.parse(JSON.stringify(s)) }), s)
  const m = { id: 'm', startMs: 0, endMs: 15000, title: '', hook: '', description: '', reason: '', score: 0, categories: ['viral'] }
  const oldKey = c.momentRenderKey({}, s, m, 'source')
  assert.equal(oldKey, c.momentRenderKey({}, { ...s, momentSearch: { kinds: ['funny'], visual: true } }, { ...m, categories: ['new_weapon'] }, 'source'), 'search metadata never invalidates finished MP4s')
  assert.deepEqual(c.clipperSettings({ clipper: { moments: [m] } }).moments[0].categories, ['viral'])
  assert.equal(c.momentCategoryLabel('funny'), 'Kocak', 'saved funny ids keep working with the new label')
  assert.deepEqual(c.momentCategories(['education', 'absurd', 'funny', 'education']), ['funny', 'absurd', 'education'])
  const scenes = Array.from({ length: 200 }, (_, i) => ({ start: i, end: i + .8, text: `Konteks ${i}.` }))
  scenes[20].text = 'Tenang, gue jago parkir, eh malah nabrak pagar!'
  scenes[24].text = 'Kesalahannya terlalu cepat belok, tunggu roda depan melewati pagar baru belok.'
  scenes[60].text = 'NPC sudah turun tetapi mobilnya malah jalan sendiri!'
  scenes[100].text = 'Mungkin tombol ini bikin kebal, tapi saya cuma nebak belum pernah coba.'
  globalThis.__momentAnswer = async r => {
    assert(r.system.includes('absurd (Konyol / Absurd)') && r.system.includes('education (Edukasi / Tips)'))
    assert(r.system.includes('BOTH parts are present within that clip'))
    if (r.name === 'clipper_moments') {
      const make = (first, last, event, category, score, key, evidenceLine = event) => ({ first, last, eventLine: event, payoffLine: last, eventKey: key, categories: [category], score, title: key, hook: '', description: '', reason: 'Pemain menabrak pagar setelah menyombongkan kemampuan parkir, lalu menjelaskan cara menghindari kesalahannya.', evidenceSource: 'transcript', evidenceLine, evidenceQuote: scenes[evidenceLine - 1].text })
      return { moments: [
        make(19, 23, 21, 'funny', 95, 'parking-fence'),
        make(19, 28, 21, 'education', 94, 'parking-fence', 25),
        make(59, 65, 61, 'absurd', 93, 'npc-car'),
        make(99, 105, 101, 'education', 92, 'guessing'),
        make(150, 155, 151, 'absurd', 85, 'parking-fence'),
        { ...make(79, 85, 81, 'absurd', 91, 'silent-anomaly'), evidenceSource: 'visual', evidenceQuote: 'Supplied frames show an unmanned car rolling away after an NPC exits.' }
      ] }
    }
    if (r.name === 'clipper_moments_rank') {
      const pool = JSON.parse(r.prompt)
      return { ids: pool.filter(p => p.title !== 'guessing').map(p => p.id) }
    }
    const { candidate: m } = JSON.parse(r.prompt)
    return { confirmed: true, categories: m.categories, score: m.score, reason: m.reason, evidenceSource: 'visual', evidenceLine: 1, evidenceQuote: 'The supplied frames confirm the incident and explanation.' }
  }
  const sceneInput = { ...input, lines: scenes, durationSec: 200, options: { kinds: ['funny', 'absurd', 'education'], visual: false } }
  result = await c.searchSourceMoments(sceneInput)
  assert.equal(result.moments.length, 2, 'one incident produces one clip; guesses and unsupported silent visuals are excluded')
  const parking = result.moments.find(m => m.title === 'parking-fence')
  assert.deepEqual(parking.categories, ['funny', 'education'], 'merge supported labels without duplicating an incident')
  assert(parking.startMs < scenes[20].start * 1000 && parking.endMs >= scenes[27].end * 1000, 'the single clip contains quip, crash, reaction and explanation')
  assert(!parking.categories.includes('absurd'), 'a label from a distant replay is not attached to a clip without its evidence')
  assert.deepEqual(result.moments.find(m => m.title === 'npc-car').categories, ['absurd'])
  result = await c.searchSourceMoments({ ...sceneInput, options: { kinds: ['funny'], visual: false } })
  assert.equal(result.moments.length, 1)
  assert.deepEqual(result.moments[0].categories, ['funny', 'education'], 'a supported secondary label can accompany a clip even when only Kocak was selected')
  result = await c.searchSourceMoments({ ...sceneInput, options: { kinds: ['absurd'], visual: true } })
  assert(result.moments.some(m => m.title === 'silent-anomaly'), 'a silent visual anomaly is eligible with supplied frames and confirmation')
  const saved = c.clipperSettings({ clipper: { momentSearch: sceneInput.options, moments: [parking] } })
  assert.deepEqual(c.clipperSettings({ clipper: JSON.parse(JSON.stringify(saved)) }), saved)
  console.log(`PASS moment kind selection, defaults, source-wide search, overlap, evidence, ranking, multi-select, fewer/zero results, duplicates, intact payoff, visual confirmation, persistence and render stability (${requests.length} mock LLM requests)`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
