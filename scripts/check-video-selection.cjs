/* Offline checks for editorial recommendations and selection before paid jobs. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/video-selection-'))
const fixture = () => Array.from({ length: 20 }, (_, i) => ({
  id: `clip-${i + 1}`, projectId: 'project', title: `Adegan ${i + 1}`, narration: 'Air laut mengalir.',
  visualPrompt: 'A wave reaches the shore.', imageAssetId: `image-${i + 1}`, videoAssetId: null, durationMs: 4000, shots: []
}))
global.__selectionClips = fixture()
global.__selectionCalls = []
global.__selectionReply = { recommendations: [{ clipId: 'clip-11', reason: 'Ombak memberi gerakan yang kuat.' }] }
async function bundle(entry, name, mocks = {}) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'), plugins: [{ name: 'fixtures', setup(b) {
    for (const [suffix, contents] of Object.entries(mocks)) b.onLoad({ filter: new RegExp(suffix + '$') }, () => ({ contents, loader: 'js' }))
  } }] })
  return require(outfile)
}
async function main() {
  const { selectedVideoClips } = await bundle('src/shared/videoSelection.ts', 'selection')
  const { recommendVideoClips } = await bundle('src/main/videoRecommendations.ts', 'recommendations', {
    'repo[.]ts': `export const clipsOf = () => globalThis.__selectionClips; export const getProject = () => ({title:'Laut',synopsis:'Kisah laut'});`,
    'llm[.]ts': `export const generateJson = async req => { globalThis.__selectionCalls.push(req); if(globalThis.__selectionReply instanceof Error) throw globalThis.__selectionReply; return globalThis.__selectionReply; };`
  })
  const clips = fixture()
  const ids = ['clip-11', 'clip-12', 'clip-15', 'clip-20']
  assert.deepEqual(selectedVideoClips(clips, ids).map(c => c.id), ids)
  assert.deepEqual(selectedVideoClips(clips, ['clip-11', 'clip-11']).map(c => c.id), ['clip-11'])
  clips[0].imageAssetId = null
  assert.equal(selectedVideoClips(clips, ids).length, 4, 'unselected missing images must not block')
  clips[11].videoAssetId = 'existing-video'
  assert.deepEqual(selectedVideoClips(clips, ids).map(c => c.id), ['clip-11', 'clip-15', 'clip-20'])
  for (const input of [[], null, 'clip-11', [123], ['other-project-clip'], ['clip-11', 'other-project-clip'], ['clip-1']]) {
    assert.throws(() => selectedVideoClips(clips, input))
  }
  assert.equal(selectedVideoClips(fixture()).length, 20, 'legacy all-clips call remains supported')
  console.log('PASS exact selection, duplicates, existing videos, invalid inputs and project ownership')

  const before = JSON.stringify(global.__selectionClips)
  const result = await recommendVideoClips('project', 4)
  assert.equal(result.length, 1, 'limit must not force a quota')
  assert.equal(JSON.stringify(global.__selectionClips), before, 'recommendation is read only')
  const request = global.__selectionCalls.at(-1)
  assert.equal(JSON.parse(request.prompt).clips[10].number, 11)
  assert.equal(JSON.parse(request.prompt).maximumClips, 4)
  assert.match(request.system, /have not seen the actual images/)
  assert.match(request.system, /Indonesian/)
  console.log('PASS script context, selective maximum and read-only recommendations')

  global.__selectionClips[11].videoAssetId = 'existing'
  global.__selectionClips[14].imageAssetId = null
  global.__selectionReply = { recommendations: [
    { clipId: 'clip-12', reason: 'Already video' }, { clipId: 'clip-15', reason: 'No image' },
    { clipId: 'invented', reason: 'Invented ID' }, { clipId: 'clip-11', reason: '  Ombak bergerak.  ' },
    { clipId: 'clip-11', reason: 'Duplicate' }, { clipId: 'clip-1', reason: ' ' },
    { clipId: 'clip-20', reason: 'Penutup dramatis.' }, { clipId: 'clip-19', reason: 'Over limit' }
  ] }
  assert.deepEqual(await recommendVideoClips('project', 2), [
    { clipId: 'clip-11', reason: 'Ombak bergerak.' }, { clipId: 'clip-20', reason: 'Penutup dramatis.' }
  ])
  console.log('PASS hallucinated, duplicate, unavailable and excess recommendations are removed')
  const count = global.__selectionCalls.length
  for (const input of [0, 51, 1.5, NaN, '4']) await assert.rejects(recommendVideoClips('project', input), /antara 1 dan 50/)
  assert.equal(global.__selectionCalls.length, count)
  global.__selectionReply = { recommendations: [{ clipId: 'invented', reason: 'Bad' }] }
  await assert.rejects(recommendVideoClips('project', 4), /belum memilih/)
  global.__selectionReply = new Error('AI unavailable')
  await assert.rejects(recommendVideoClips('project', 4), /AI unavailable/)
  global.__selectionClips = []
  await assert.rejects(recommendVideoClips('project', 4), /Belum ada gambar/)
  console.log('PASS invalid limits, empty results and AI failures never become video jobs')
}
main().catch(e => { console.error(e); process.exitCode = 1 })
