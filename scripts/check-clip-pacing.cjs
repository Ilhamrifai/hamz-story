// Offline script planning checks; AI calls are fixtures and the database is replaced in memory.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp/clip-pacing-'))
async function bundle(entry, name, mocks = {}) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'),
    plugins: [{ name: 'fixtures', setup(build) {
      build.onLoad({ filter: /src[\\/]main[\\/].*\.ts$/ }, args => {
        const key = path.relative(repo, args.path).replaceAll('\\', '/')
        return mocks[key] ? { contents: mocks[key], loader: 'ts' } : undefined
      })
    } }] })
  return require(outfile)
}
async function main() {
  const { clipCountFor, clipEstimateFor } = await bundle('src/shared/models.ts', 'models')
  for (const [seconds, count] of [[30, 3], [60, 6], [90, 9], [120, 12], [180, 18], [300, 30], [600, 60]]) {
    assert.equal(clipEstimateFor(seconds, 10), count)
    assert.equal(clipCountFor(seconds, 10), count)
  }
  assert.equal(clipEstimateFor(600, null), 109)
  for (const pace of [3, 2, 1, 0.5]) {
    assert.equal(clipCountFor(600, pace), 109)
    assert.equal(clipEstimateFor(600, pace), Math.round(600 / pace))
  }
  const narration = Array.from({ length: 24 }, (_, i) => 'kata' + i).join(' ') + '.'
  global.__pacingProject = { id: 'p', synopsis: 'Kapal tiba di pelabuhan.', language: 'id', durationSec: 600, clipSec: 10, editor: {} }
  const requests = []
  global.__pacingGenerate = async req => {
    requests.push(req)
    if (req.name === 'outline') {
      const [, from, to] = req.prompt.match(/Plan scenes (\d+) to (\d+)/)
      return { title: 'Kapal di pelabuhan', scenes: Array.from({ length: +to - +from + 1 }, (_, i) => ({ title: 'Adegan ' + (+from + i), story: 'Kapal mendekati dermaga.' })) }
    }
    if (req.name === 'narration') {
      const [, from, to] = req.prompt.match(/voice-over for scenes (\d+) to (\d+)/)
      return { scenes: Array.from({ length: +to - +from + 1 }, (_, i) => ({ scene: +from + i, narration })) }
    }
    const count = +req.prompt.match(/Write exactly (\d+) scenes/)[1]
    return { title: 'Kapal', scenes: Array.from({ length: count }, () => ({ title: 'Adegan', story: 'Kapal bergerak.', narration })) }
  }
  const story = await bundle('src/main/story.ts', 'story', {
    'src/main/repo.ts': `export const getProject=()=>globalThis.__pacingProject;export const getBundle=()=>({project:globalThis.__pacingProject});export const replaceScript=(id,title,clips)=>globalThis.__pacingClips=clips;export const clipsOf=()=>[];export const charactersOf=()=>[];export const getAsset=()=>null;export const getClip=()=>null;export const patchEditor=()=>{};export const applyVisuals=()=>{};export const patchClip=()=>{};export const patchClipText=()=>{};`,
    'src/main/services/llm.ts': 'export const generateJson=req=>globalThis.__pacingGenerate(req);',
    'src/main/events.ts': 'export const emit={progress:()=>{}};',
    'src/main/similarity.ts': 'export const recentHikmahScripts=()=>[];',
    'src/main/research.ts': 'export const usableFacts=()=>[];',
    'src/main/cooking.ts': "export const generateCookingPlan=()=>{throw Error('Unexpected cooking planner')};",
    'src/main/geo.ts': "export const generateGeoPlan=()=>{throw Error('Unexpected geo planner')};export const suggestGeoIdeas=()=>{throw Error('Unexpected geo ideas')};"
  })
  await story.generateScript('p')
  assert.equal(global.__pacingClips.length, 60)
  assert(global.__pacingClips.every(c => c.narration === narration && c.durationMs > 9000 && c.durationMs < 11000))
  assert.equal(requests.filter(r => r.name === 'outline').length, 2)
  assert.equal(requests.filter(r => r.name === 'narration').length, 4)
  assert(requests.every(r => r.system.includes('about 24 spoken words per scene')))
  global.__pacingProject.durationSec = 60
  await story.generateScript('p')
  assert.equal(global.__pacingClips.length, 6)
  assert.match(requests.at(-1).schema.properties.scenes.items.properties.narration.description, /10 seconds/)
  global.__pacingProject.clipSec = 1
  await story.generateScript('p')
  assert(global.__pacingClips.length > 11)
  assert(global.__pacingClips.some(c => c.title.includes('(1/')))
  assert.match(requests.at(-1).system, /10 to 18 spoken words/)
  global.__pacingProject.clipSec = null
  await story.generateScript('p')
  assert.equal(global.__pacingClips.length, 11)
  console.log('PASS 10-second estimates for all duration choices, actual 60-scene batched and 6-scene scripts, narration budgets, and existing automatic/fast-cut behavior. No API or user data used.')
  console.log('Artifacts: ' + work)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
