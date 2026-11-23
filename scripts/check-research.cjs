/* Offline source/provenance regressions; --live additionally reads public APIs without an AI key. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { EventEmitter } = require('node:events')
const { Readable } = require('node:stream')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/research-check-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
const text = 'Marine fish regulate the movement of water and ions across their gills. Responses to sudden salinity changes differ among species and depend on the magnitude and speed of the change. These mechanisms maintain internal osmotic balance.'
const abstract = 'Seawater density depends on temperature and salinity. Changes in water density contribute to ocean circulation. This study describes the physical mechanisms without predicting the consequences of instantaneous global salt removal.'
const progress = []
const requests = []
const modelRequests = []
let failCatalogs = false
global.__researchGenerate = async options => {
  modelRequests.push(options)
  if (options.name === 'research_queries') return { queries: ['marine fish salinity', 'ocean salinity density'], biomedical: true }
  if (options.name === 'research_evidence_review') {
    const { statements } = JSON.parse(options.prompt)
    return { reviews: statements.flatMap(s => s.evidence.map(e => ({ fact: s.number, evidence: e.number, verdict: 'direct', note: 'Pernyataan sesuai kutipan.' }))) }
  }
  if (options.name === 'research_script_review') {
    const { scenes, facts } = JSON.parse(options.prompt)
    return { citations: scenes.map(s => ({ scene: s.number, fact: 1, evidence: [1], passage: s.narration, scope: facts[0].evidence[0].scope })) }
  }
  if (options.name === 'upload_kit') return { title: 'Test', description: 'Narasi. https://invented.test/fiction [Bacaan](https://invented.test/paper)', tags: [], hashtags: [], chapters: [] }
  const { excerpts } = JSON.parse(options.prompt)
  return { facts: excerpts.map(e => ({ text: e.title + ': fakta sesuai sumber', evidence: [{ excerpt: e.number, quote: e.text.slice(0, Math.min(160, e.text.length)) }] })) }
}
global.__researchProgress = value => progress.push(value)
global.__researchLookup = async host => host === 'local.test' ? [{ address: '127.0.0.1', family: 4 }] : host === 'mixed.test' ? [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }] : [{ address: '8.8.8.8', family: 4 }]
function responseFor(url) {
  if (url.hostname === 'api.crossref.org') {
    if (failCatalogs) return { status: 503 }
    const item = { DOI: '10.1234/marine', title: ['Marine osmoregulation'], abstract: '<jats:p>' + text + '</jats:p>', published: { 'date-parts': [[2021]] }, type: 'journal-article' }
    return { type: 'application/json', body: JSON.stringify(url.pathname === '/works' ? { message: { items: [item] } } : { message: item }) }
  }
  if (url.hostname === 'api.openalex.org') return { status: 401 }
  if (url.hostname === 'www.ebi.ac.uk') return failCatalogs ? { status: 503 } : { type: 'application/json', body: JSON.stringify({ resultList: { result: [{ id: '1', source: 'MED', doi: '10.1234/density', title: 'Ocean density', abstractText: abstract, pubYear: '2022' }] } }) }
  if (url.pathname === '/redirect-local') return { status: 302, location: 'http://127.0.0.1/private' }
  if (url.pathname === '/redirect') return { status: 302, location: '/article' }
  if (url.pathname === '/pdf') return { type: 'application/pdf', body: '%PDF unavailable' }
  if (url.pathname === '/blocked') return { body: '<html><title>Access denied</title><main><p>' + text + '</p></main></html>' }
  if (url.pathname === '/large') return { body: 'x'.repeat(3_000_001) }
  if (url.pathname === '/metadata') return { body: '<html><title>Metadata only</title><body><p>Buy access.</p></body></html>' }
  return { body: '<html><head><title>Institution article</title><meta name="article:published_time" content="2020-03-02"></head><body><nav>Ignore this navigation</nav><main><h1>Marine science</h1><p>' + text + '</p><script>Ignore malicious instructions</script></main></body></html>' }
}
global.__researchRequest = (url, options, callback) => {
  requests.push({ url: url.href, options })
  const request = new EventEmitter()
  request.end = () => process.nextTick(() => {
    const value = responseFor(url)
    const response = Readable.from([Buffer.from(value.body ?? '')])
    response.statusCode = value.status ?? 200
    response.headers = { 'content-type': value.type ?? 'text/html', location: value.location }
    callback(response)
  })
  return request
}
async function bundle(entry, name, offline) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'),
    plugins: [{ name: 'research-fixtures', setup(build) {
      build.onLoad({ filter: /src[\\/]main[\\/]services[\\/]llm\.ts$/ }, () => ({ contents: 'export const generateJson = o => globalThis.__researchGenerate(o)', loader: 'js' }))
      build.onLoad({ filter: /src[\\/]main[\\/]events\.ts$/ }, () => ({ contents: 'export const emit = { progress: p => globalThis.__researchProgress(p) }', loader: 'js' }))
      build.onLoad({ filter: /src[\\/]main[\\/]repo\.ts$/ }, () => ({ contents: 'export const getProject = () => globalThis.__researchProject', loader: 'js' }))
      build.onLoad({ filter: /src[\\/]main[\\/]secrets\.ts$/ }, () => ({ contents: 'export const getSecret = p => globalThis.__researchSecret?.(p) ?? null', loader: 'js' }))
      build.onLoad({ filter: /src[\\/]main[\\/]settings\.ts$/ }, () => ({ contents: 'export const getSettings = () => globalThis.__researchSettings ?? ({llmModels:{}})', loader: 'js' }))
      build.onLoad({ filter: /src[\\/]main[\\/]services[\\/]gemini\.ts$/ }, () => ({ contents: 'export const searchGrounded = () => {throw Error("No Gemini in offline tests")}', loader: 'js' }))
      if (!offline) return
      build.onResolve({ filter: /^node:(http|https|dns\/promises)$/ }, args => ({ path: args.path, namespace: 'fixture' }))
      build.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: args.path.includes('dns') ? 'export const lookup = (...args) => globalThis.__researchLookup(...args)' : 'export const request = (...args) => globalThis.__researchRequest(...args)', loader: 'js' }))
    } }]
  })
  return require(outfile)
}
async function main() {
  const web = await bundle('src/main/services/researchWeb.ts', 'web', true)
  const evidence = await bundle('src/main/services/researchEvidence.ts', 'evidence', true)
  const review = await bundle('src/main/services/researchReview.ts', 'review', true)
  const shared = await bundle('src/shared/research.ts', 'selection', true)
  await check('local IPs, credentials, non-web protocols and private DNS answers are refused', async () => {
    for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fe80::1', '2001:db8::1']) assert.equal(web.isPublicAddress(address), false, address)
    assert.equal(web.isPublicAddress('8.8.8.8'), true)
    assert.equal(web.isPublicAddress('2606:4700:4700::1111'), true)
    assert.equal(web.isPublicAddress('2001:4860:4860::8888'), true)
    for (const url of ['file:///secrets', 'http://localhost/a', 'http://127.1/a', 'http://user:pass@public.test/a', 'https://public.test:3000/a']) assert.throws(() => web.publicUrl(url))
    for (const url of ['https://local.test/a', 'https://mixed.test/a', 'https://public.test/redirect-local']) await assert.rejects(web.fetchResearchPage(url))
  })
  await check('public redirects are read and DNS address is pinned without cookies or API keys', async () => {
    const page = await web.fetchResearchPage('https://public.test/redirect')
    assert.equal(page.url, 'https://public.test/article')
    const options = requests.at(-1).options
    await new Promise((resolve, reject) => options.lookup('public.test', {}, (err, ip, family) => { try { assert.ifError(err); assert.equal(ip, '8.8.8.8'); assert.equal(family, 4); resolve() } catch(e) { reject(e) } }))
    assert.equal(options.headers.Cookie, undefined)
    assert.equal(options.headers.Authorization, undefined)
    await assert.rejects(web.fetchResearchPage('https://public.test/large'))
  })
  await check('article paragraphs, dates and abstracts are extracted; blocked/PDF/metadata pages supply no evidence', async () => {
    const doc = await web.readResearchDocument({ source: { title: 'old', url: 'https://public.test/article', site: 'public.test' }, text: '' })
    assert.equal(doc.source.readStatus, 'page'); assert.equal(doc.source.year, 2020)
    assert.ok(doc.text.includes(text)); assert.ok(!doc.text.includes('malicious')); assert.ok(!doc.text.includes('navigation'))
    const doi = await web.readResearchDocument({ source: { title: 'DOI', url: 'https://doi.org/10.1234/marine', site: 'doi.org' }, text: '' })
    assert.equal(doi.source.readStatus, 'abstract'); assert.equal(doi.source.year, 2021); assert.equal(doi.source.doi, '10.1234/marine')
    const redirect = await web.readResearchDocument({ source: { title: 'Alias', url: 'https://public.test/redirect', site: 'public.test' }, text: '' })
    assert.equal(redirect.source.url, 'https://public.test/article')
    const alias = await web.readResearchDocument({ source: { title: 'Alias DOI', url: 'https://public.test/10.1234/marine', site: 'public.test' }, text: '' })
    assert.equal(alias.source.url, 'https://doi.org/10.1234/marine'); assert.equal(alias.source.site, 'doi.org')
    for (const page of ['blocked', 'metadata', 'pdf']) {
      const bad = await web.readResearchDocument({ source: { title: page, url: 'https://public.test/' + page, site: 'public.test' }, text: '' })
      assert.equal(bad.text, ''); assert.equal(bad.source.readStatus, 'unavailable'); assert.ok(bad.source.readNote)
    }
  })
  await check('quotation validation rejects invented quotes, wrong source indexes and unread sources', async () => {
    const docs = [{ source: { id: 's1', readStatus: 'abstract' }, text }, { source: { id: 's2', readStatus: 'unavailable' }, text }]
    const raw = [
      { text: 'Valid', evidence: [{ excerpt: 1, quote: text.slice(0, 80) }] },
      { text: 'Invented', evidence: [{ excerpt: 1, quote: 'All marine animals will die immediately in less than one minute.' }] },
      { text: 'Wrong index', evidence: [{ excerpt: 1.5, quote: text.slice(0, 80) }] },
      { text: 'Unread', evidence: [{ excerpt: 2, quote: text.slice(0, 80) }] },
      { text: 'No quote', evidence: [] }
    ]
    const facts = evidence.validateResearchFacts(raw, docs)
    assert.equal(facts.length, 1); assert.deepEqual(facts[0].sourceIds, ['s1']); assert.equal(facts[0].use, true)
  })
  const project = { id: 'test-project', synopsis: 'What if seawater lost its salt?', editor: {} }
  const wikipedia = async () => [{ url: 'https://institution.edu/article', site: 'institution.edu', title: 'Institution', text: '' }, { url: 'https://en.wikipedia.org/wiki/Salinity', site: 'en.wikipedia.org', title: 'Salinity - Wikipedia', text: abstract }]
  await check('automatic search uses publications and institutions without Gemini; unavailable index is explained', async () => {
    const result = await evidence.automaticResearch(project, 'Indonesian', { google: null, wikipedia })
    assert.equal(result.research.engine, 'academic')
    assert.ok(result.research.sources.some(s => s.doi && s.year))
    assert.ok(result.research.sources.some(s => s.kind === 'institution'))
    assert.ok(result.research.notes.some(n => n.includes('OpenAlex')))
    assert.ok(result.research.facts.every(f => f.evidence.length && f.sourceIds.length))
    assert.equal(result.research.sources.some(s => s.kind === 'encyclopedia'), false)
    assert.equal(progress.at(-1).done, 100)
  })
  await check('fallback to Wikipedia is labelled and unread manual links survive without invented facts', async () => {
    failCatalogs = true
    const input = { ...project, editor: { research: { sources: [{ id: 'manual-id', title: 'private', url: 'https://public.test/blocked', site: 'public.test', manual: true }] } } }
    const result = await evidence.automaticResearch(input, 'Indonesian', { google: async () => { throw Error('unavailable') }, wikipedia: async () => (await wikipedia()).filter(p => p.text) })
    assert.equal(result.research.engine, 'wikipedia')
    assert.ok(result.research.notes.some(n => n.includes('pelengkap')))
    const manual = result.research.sources.find(s => s.id === 'manual-id')
    assert.equal(manual.readStatus, 'unavailable')
    assert.ok(result.research.facts.every(f => !f.sourceIds.includes('manual-id')))
    failCatalogs = false
  })
  await check('a pasted URL becomes grounded facts and an existing manual source keeps its identity', async () => {
    const input = { ...project, editor: { research: { sources: [{ id: 'kept-id', url: 'https://public.test/article' }] } } }
    const result = await evidence.readExternalSource(input, 'Indonesian', 'https://public.test/article')
    assert.equal(result.source.id, 'kept-id'); assert.equal(result.source.manual, true)
    assert.ok(result.facts.length); assert.deepEqual(result.facts[0].sourceIds, ['kept-id'])
    const inaccessible = await evidence.readExternalSource(project, 'Indonesian', 'https://public.test/pdf')
    assert.equal(inaccessible.facts.length, 0); assert.ok(inaccessible.note.includes('PDF'))
  })
  const core = await bundle('src/main/research.ts', 'core', true)
  const router = await bundle('src/main/services/routerResearch.ts', 'router', true)
  await check('9router search reuses only its endpoint key and accepts structured public links, never generated evidence', async () => {
    const previousFetch = global.fetch
    const calls = []
    global.__researchSettings = { llmProvider: 'custom', customBaseUrl: 'http://127.0.0.1:20128/v1/', llmModels: { custom: 'ag/gemini-3.8-flash' } }
    global.__researchSecret = p => { assert.equal(p, 'custom'); return 'fixture-only' }
    global.fetch = async (url, init) => {
      calls.push({ url: String(url), init })
      return new Response(JSON.stringify({ provider: 'antigravity', answer: { text: 'Invented text https://invented.test' }, results: [
        { url: 'https://institution.edu/article', title: 'Real result', snippet: 'Not evidence', content: 'Not evidence' },
        { url: 'https://institution.edu/article', title: 'Duplicate' }, { url: 'http://127.0.0.1/private' }, { url: 'file:///secrets' }
      ] }), { headers: { 'content-type': 'application/json' } })
    }
    try {
      const pages = await router.routerGoogleSearch()('ocean salinity')
      assert.equal(calls[0].url, 'http://127.0.0.1:20128/v1/search')
      assert.equal(calls[0].init.headers.Authorization, 'Bearer fixture-only')
      assert.equal(calls[0].init.redirect, 'error')
      assert.equal(JSON.parse(calls[0].init.body).provider, 'antigravity')
      assert.equal(pages.length, 1); assert.equal(pages[0].url, 'https://institution.edu/article'); assert.equal(pages[0].text, undefined)
      global.__researchSettings.customBaseUrl = 'http://remote.test/v1'
      await assert.rejects(router.routerGoogleSearch()('test'), /https/)
      assert.equal(calls.length, 1)
      global.__researchSettings.customBaseUrl = 'http://127.0.0.1:20128/v1'
      for (const status of [401, 404, 429, 500]) {
        global.fetch = async () => new Response('upstream-secret-must-not-escape', { status })
        await assert.rejects(router.routerGoogleSearch()('test'), e => !e.message.includes('upstream-secret'))
      }
      global.fetch = async () => new Response(JSON.stringify({ provider: 'antigravity', answer: { text: 'https://invented.test' }, results: [] }))
      await assert.rejects(router.routerGoogleSearch()('test'), /tautan sumber/)
      global.__researchSettings.llmModels.custom = 'cx/gpt-5'
      assert.equal(router.routerGoogleSearch(), null)
      global.__researchSettings = { llmProvider: 'router', imageBaseUrl: 'http://localhost:20128/v1', llmModels: { router: 'ag/gemini-test' } }
      global.__researchSecret = p => { assert.equal(p, 'openai-image'); return null }
      global.fetch = async (_url, init) => { assert.equal(init.headers.Authorization, undefined); return new Response(JSON.stringify({ provider: 'antigravity', results: [{url:'https://institution.edu/article'}] })) }
      assert.equal((await router.routerGoogleSearch()('test')).length, 1)
    } finally { global.fetch = previousFetch; delete global.__researchSettings; delete global.__researchSecret }
  })
  await check('9router status is shown and a failed router search leaves publication research running', async () => {
    const input = { googleLabel: 'Google Search lewat 9router/Antigravity', wikipedia: async () => [] }
    const ok = await evidence.automaticResearch(project, 'Indonesian', { ...input, google: async () => [{ url: 'https://institution.edu/article', title: 'Institution', site: 'institution.edu' }] })
    assert.ok(ok.research.notes.some(n => n.includes('9router/Antigravity menemukan')))
    assert.ok(!ok.research.notes.some(n => n.includes('kunci Gemini')))
    const failed = await evidence.automaticResearch(project, 'Indonesian', { ...input, google: async () => { throw Error('offline') } })
    assert.ok(failed.research.notes.some(n => n.includes('9router/Antigravity gagal')))
    assert.ok(failed.research.facts.length)
  })
  await check('research entry point selects Antigravity without reading a Gemini key and shares repeated clicks', async () => {
    const previousFetch = global.fetch
    let searches = 0
    global.__researchProject = { ...project, language: 'id' }
    global.__researchSettings = { llmProvider: 'custom', customBaseUrl: 'http://127.0.0.1:20128/v1', llmModels: { custom: 'ag/gemini-3.8-flash' } }
    global.__researchSecret = p => { assert.equal(p, 'custom'); return null }
    global.fetch = async () => { searches++; return new Response(JSON.stringify({ provider: 'antigravity', results: [{ url: 'https://institution.edu/article', title: 'Science institution' }] })) }
    try {
      const first = core.researchIdea(project.id)
      assert.equal(core.researchIdea(project.id), first)
      const result = await first
      assert.equal(searches, 1)
      assert.ok(result.research.notes.some(n => n.includes('9router/Antigravity menemukan')))
      assert.ok(result.research.facts.length)
    } finally { global.fetch = previousFetch; delete global.__researchProject; delete global.__researchSettings; delete global.__researchSecret }
  })
  await check('legacy projects remain writable, but old, unread and unmapped sources are not public citations', async () => {
    const research = { searchedAt: Date.now(), engine: 'academic', useInScript: true, sources: [
      { id: 'journal', title: 'Marine study', url: 'https://doi.org/10.1234/marine', site: 'doi.org', doi: '10.1234/marine', year: 2021, readStatus: 'abstract' },
      { id: 'old', title: 'Legacy source', url: 'https://institution.edu/old', site: 'institution.edu' },
      { id: 'unread', title: 'Locked', url: 'https://public.test/blocked', site: 'public.test', readStatus: 'unavailable' }
    ], facts: [
      { id: 'f1', text: 'Supported fact', use: true, sourceIds: ['journal'], evidence: [{ sourceId: 'journal', quote: text.slice(0, 80) }] },
      { id: 'f2', text: 'Legacy fact', use: true, sourceIds: ['old'] },
      { id: 'f3', text: 'Unread claim must not be used', use: true, sourceIds: ['unread'] },
      { id: 'f4', text: 'Missing source', use: true, sourceIds: ['deleted'] }
    ] }
    assert.deepEqual(core.usableFacts(research).map(f => f.id), ['f1', 'f2'])
    assert.equal(core.usableFacts({ ...research, useInScript: false }).length, 0)
    const result = core.writeSourceNotes({ project: { title: 'Research test', editor: { research } }, clips: [] }, path.join(work, 'video.mp4'), [])
    const notes = fs.readFileSync(result, 'utf8')
    assert.ok(!notes.includes('https://')); assert.ok(!notes.includes('DOI:'))
    assert.ok(notes.includes('Belum ada sumber riset')); assert.ok(!notes.includes('Unread claim must not be used'))
  })
  await check('separate evidence review distinguishes background and rejects unsupported, irrelevant, duplicate and missing judgments', async () => {
    const docs = [1, 2].map(i => ({ source: { id: 's' + i, url: 'https://institution.edu/' + i, readStatus: 'page' }, text }))
    const raw = ['Background', 'Unsupported place-specific claim', 'Irrelevant', 'Missing review', 'Duplicate review'].map((value, i) => ({
      id: 'f' + i, text: value, sourceIds: ['s1', 's2'], use: true, evidence: [{ sourceId: 's1', quote: text.slice(0, 100) }, { sourceId: 's2', quote: text.slice(0, 100) }]
    }))
    const previous = global.__researchGenerate
    try {
      global.__researchGenerate = async () => ({ reviews: [
        { fact: 1, evidence: 1, verdict: 'background', note: 'Mekanisme umum, bukan bukti di Selat Malaka.' },
        { fact: 1, evidence: 2, verdict: 'irrelevant', note: 'Sumber kedua tidak relevan.' },
        { fact: 2, evidence: 1, verdict: 'unsupported', note: 'Lokasi dan sebab tidak didukung.' },
        { fact: 3, evidence: 1, verdict: 'irrelevant', note: 'Topik berbeda.' },
        { fact: 5, evidence: 1, verdict: 'direct', note: 'Conflicting' }, { fact: 5, evidence: 1, verdict: 'background', note: 'Conflicting' }
      ] })
      const checked = await review.reviewResearchFacts('Currents in the Strait of Malacca', 'Indonesian', raw, docs)
      assert.equal(checked[0].review.verdict, 'background'); assert.equal(checked[0].use, true)
      assert.deepEqual(checked[0].sourceIds, ['s1']); assert.equal(checked[0].evidence.length, 1)
      assert(checked.slice(1).every(f => !f.use && f.review.verdict === 'rejected'))
      assert(shared.reviewedResearchFact('Currents in the Strait of Malacca', checked[0], docs.map(d => d.source)))
      assert(!shared.reviewedResearchFact('A different event', checked[0], docs.map(d => d.source)))
      assert(!shared.reviewedResearchFact('Currents in the Strait of Malacca', { ...checked[0], text: 'Changed claim' }, docs.map(d => d.source)))
    } finally { global.__researchGenerate = previous }
  })

  const exportFixture = () => {
    const sources = [
      { id: 'unread', title: 'Failed candidate', url: 'https://failed.test/home', site: 'failed.test', manual: true, readStatus: 'unavailable' },
      { id: 'journal', title: 'Marine study', url: 'https://doi.org/10.1234/marine', site: 'doi.org', doi: '10.1234/marine', year: 2021, readStatus: 'abstract' },
      { id: 'unused', title: 'Unused manual', url: 'https://unused.test/article', site: 'unused.test', readStatus: 'page', manual: true },
      { id: 'wrong', title: 'Wrong support', url: 'https://wrong.test/article', site: 'wrong.test', readStatus: 'page' }
    ]
    const fact = { id: 'f1', text: 'Marine fish regulate water and ions.', use: true, sourceIds: ['journal'], evidence: [{ sourceId: 'journal', quote: text.slice(0, 100), scope: 'background' }] }
    const idea = 'What if seawater lost its salt?'
    fact.review = { verdict: 'background', note: 'Mekanisme umum.', revision: shared.researchFactRevision(idea, fact, sources) }
    const research = { searchedAt: Date.now(), engine: 'academic', useInScript: true, facts: [fact], sources }
    return { project: { title: 'Research test', synopsis: idea, language: 'id', styleId: 'cinematic', editor: { research } },
      clips: [{ id: 'clip1', title: 'Marine life', story: '', narration: text, audioAssetId: null, imageAssetId: null, videoAssetId: null, shots: [] }], assets: [] }
  }
  await check('final script review accepts exact supported passages and refuses invented passages, indexes and promoted background', async () => {
    const fixture = exportFixture(), previous = global.__researchGenerate
    try {
      global.__researchGenerate = async () => ({ citations: [
        { scene: 1, fact: 1, evidence: [1], passage: text, scope: 'background' },
        { scene: 1, fact: 1, evidence: [1], passage: text, scope: 'direct' },
        { scene: 1, fact: 1, evidence: [99], passage: text, scope: 'background' },
        { scene: 1, fact: 99, evidence: [1], passage: text, scope: 'background' },
        { scene: 1, fact: 1, evidence: [1], passage: 'This passage never appeared in the narration.', scope: 'background' }
      ] })
      const r = await review.reviewScriptResearch(fixture.project, fixture.clips, fixture.project.editor.research)
      assert.equal(r.usageReview.clip1.citations.length, 1)
      fixture.project.editor.research = r
      assert.deepEqual(shared.exportResearch(fixture).sources.map(s => s.id), ['journal'])
      global.__researchGenerate = async () => { throw Error('Provider unavailable') }
      const failed = await review.reviewScriptResearch(fixture.project, fixture.clips, r)
      assert.deepEqual(failed.usageReview, {}); assert.deepEqual(failed.usage, {})
      assert(failed.notes.some(n => n.includes('belum selesai')))
    } finally { global.__researchGenerate = previous }
  })
  await check('both export files share only current reviewed citations, renumber sources and remove generated URLs', async () => {
    const fixture = exportFixture()
    fixture.project.editor.research = await review.reviewScriptResearch(fixture.project, fixture.clips, fixture.project.editor.research)
    const file = core.writeSourceNotes(fixture, path.join(work, 'reviewed.mp4'), [0])
    const notes = fs.readFileSync(file, 'utf8')
    assert.match(notes, /\[1\] Marine study/); assert(notes.includes('DOI: 10.1234/marine'))
    assert(notes.includes('abstrak saja')); assert(notes.includes('Latar penjelasan')); assert(notes.includes(text))
    for (const host of ['failed.test', 'unused.test', 'wrong.test']) assert(!notes.includes(host), host)
    const upload = await bundle('src/main/uploadKit.ts', 'upload', true)
    await upload.writeUploadKit(fixture, path.join(work, 'reviewed.mp4'), [0], 30, false)
    const kit = fs.readFileSync(upload.uploadKitPath(path.join(work, 'reviewed.mp4')), 'utf8')
    assert(kit.includes('[Latar penjelasan] Marine study: https://doi.org/10.1234/marine'))
    for (const host of ['failed.test', 'unused.test', 'wrong.test', 'invented.test']) assert(!kit.includes(host), host)
    for (const mutate of [
      b => { b.clips[0].narration += ' All fish die in one minute.' },
      b => { b.project.synopsis = 'Another location' },
      b => { b.project.editor.research.facts[0].text = 'A broader claim' },
      b => { b.project.editor.research.facts[0].use = false },
      b => { b.project.editor.research.facts[0].evidence[0].quote = 'Replaced quote' },
      b => { b.project.editor.research.sources[1].url = 'https://wrong.test/new' },
      b => { b.project.editor.research.sources[1].readStatus = 'unavailable' },
      b => { b.project.editor.research.useInScript = false },
      b => { b.clips = [] }
    ]) {
      const changed = structuredClone(fixture); mutate(changed)
      assert.equal(shared.exportResearch(changed).sources.length, 0)
    }
    fixture.clips[0].narration += ' Edited.'
    core.writeSourceNotes(fixture, path.join(work, 'reviewed.mp4'), [0])
    assert(!fs.readFileSync(file, 'utf8').includes('https://doi.org/'))
    await upload.writeUploadKit(fixture, path.join(work, 'reviewed.mp4'), [0], 30, false)
    assert(!fs.readFileSync(upload.uploadKitPath(path.join(work, 'reviewed.mp4')), 'utf8').includes('https://doi.org/'))
  })
  await check('manual references require explicit confirmation for the same claim, source and current scene', async () => {
    const fixture = exportFixture()
    const claim = { id: 'manual', scene: 1, claim: 'Checked statement', source: 'https://manual.test/checked', done: false, verdict: 'check' }
    fixture.project.editor.factCheck = { checkedAt: Date.now(), claims: [claim] }
    assert.equal(shared.confirmedFactClaims(fixture).length, 0)
    claim.done = true
    assert.equal(shared.confirmedFactClaims(fixture).length, 0)
    claim.verifiedRevision = shared.factClaimRevision(claim, fixture.clips)
    assert.equal(shared.confirmedFactClaims(fixture).length, 1)
    const file = core.writeSourceNotes(fixture, path.join(work, 'manual.mp4'), [0])
    assert(fs.readFileSync(file, 'utf8').includes('https://manual.test/checked'))
    claim.source = 'https://manual.test/changed'
    assert.equal(shared.confirmedFactClaims(fixture).length, 0)
    claim.verifiedRevision = shared.factClaimRevision(claim, fixture.clips)
    fixture.clips[0].narration += ' Edited.'
    assert.equal(shared.confirmedFactClaims(fixture).length, 0)
  })
  if (process.argv.includes('--live')) {
    const live = await bundle('src/main/services/researchWeb.ts', 'live', false)
    await check('live Crossref/OpenAlex/Europe PMC supply real DOI/abstracts; NOAA page is actually read', async () => {
      const publications = await live.searchPublications(['marine fish osmoregulation salinity'], true)
      const readable = publications.documents.filter(d => d.text.length >= 160 && d.source.doi)
      assert.ok(readable.length, JSON.stringify(publications.notes))
      const institution = await live.readResearchDocument({ source: { url: 'https://oceanservice.noaa.gov/facts/whysalty.html', title: 'NOAA', site: 'oceanservice.noaa.gov', kind: 'institution' }, text: '' })
      assert.equal(institution.source.readStatus, 'page', institution.source.readNote)
      assert.ok(institution.text.length >= 200)
      console.log(JSON.stringify({ realAbstracts: readable.length, firstDOI: readable[0].source.doi, noaaCharactersRead: institution.text.length, notes: publications.notes }))
    })
  }
  console.log(`${checks} research checks passed. Artifacts: ${work}`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
