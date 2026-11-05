const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp/motion-framing-check-'))
async function main() {
  const out = path.join(work, 'layout.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, 'src/shared/motionLayout.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs' })
  const { repairMotionFraming } = require(out)
  const broken = require('./fixtures/misframed-scene.cjs')(), original = structuredClone(broken)
  const result = repairMotionFraming(broken)
  assert.deepEqual(result.groupIds, ['world', 'tree'])
  assert.deepEqual(broken, original)
  assert.equal(result.scene.layers[0].transform.x, 500)
  assert.equal(result.scene.layers[0].transform.y, 860)
  assert.deepEqual(result.scene.layers[0].tracks.find(t => t.property === 'x').keys.map(k => k.value), [500, 506])
  assert.equal(result.scene.layers[2].transform.x, 500)
  assert.equal(result.scene.layers[2].transform.y, broken.layers[2].transform.anchorY)
  assert.deepEqual(result.scene.layers[2].tracks, broken.layers[2].tracks)
  assert.deepEqual(repairMotionFraming(result.scene).groupIds, [])
  console.log('PASS nested pivots repaired without changing source, timing, scale or drawing geometry; repair is idempotent')
  const valid = require('./fixtures/cutout-scene.cjs')()
  assert.deepEqual(repairMotionFraming(valid), { scene: valid, groupIds: [] })
  const intentional = structuredClone(broken)
  intentional.layers = intentional.layers.slice(0, 2)
  intentional.layers[0].tracks = []
  intentional.layers[0].transform.anchorX = 100; intentional.layers[0].transform.anchorY = 100
  intentional.layers[1].transform.x = 300; intentional.layers[1].transform.y = 400
  intentional.layers[1].shape.width = 100; intentional.layers[1].shape.height = 100
  assert.deepEqual(repairMotionFraming(intentional).groupIds, [])
  console.log('PASS valid layouts and visible deliberate pivots remain unchanged')
  const entrance = structuredClone(intentional)
  entrance.layers[0].transform.anchorX = 500
  entrance.layers[0].tracks = [{ property: 'x', keys: [{ time: 0, value: 0, easing: 'smooth' }, { time: 2, value: 500, easing: 'smooth' }] }]
  entrance.layers[1].transform.x = 100
  assert.deepEqual(repairMotionFraming(entrance).groupIds, [])
  console.log('PASS intentional off-screen entrances keep their motion')
  const masked = structuredClone(intentional)
  masked.layers[0].mask = { x: 0, y: 0, width: 20, height: 20 }
  assert.deepEqual(repairMotionFraming(masked).groupIds, [])
  console.log('PASS masked-out objects do not trigger a false framing repair')
  const index = process.argv.indexOf('--scene')
  if (index >= 0) {
    const scene = JSON.parse(fs.readFileSync(process.argv[index + 1], 'utf8'))
    const repair = repairMotionFraming(scene)
    assert(repair.groupIds.length > 0)
    fs.writeFileSync(path.join(work, 'repaired-scene.json'), JSON.stringify(repair.scene))
    console.log('PASS supplied scene repaired locally:', repair.groupIds.join(', '))
  }
  console.log('Artifacts:', work)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
