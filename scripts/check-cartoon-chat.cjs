const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'cartoon-chat-'))
async function bundle(file) {
  const out = path.join(work, path.basename(file) + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, file)], outfile: out, bundle: true, platform: 'node', format: 'cjs', tsconfig: path.join(repo, 'tsconfig.node.json') })
  return require(out)
}
async function main() {
  const chat = await bundle('src/shared/cartoonChat.ts'), refs = await bundle('src/shared/cartoonReferences.ts')
  const core = await bundle('src/shared/cartoon.ts'), drawing = await bundle('src/renderer/src/cartoon/chat.ts')
  const raw = { title: 'Bu Maya', start: 1, end: 8, mode: 'phone', position: 'right', messages: [
    { sender: 'Nara', text: 'Sebentar lagi, Bu.', side: 'outgoing', typingAt: 2, at: 5 },
    { sender: 'Bu Maya', text: 'Laporan sudah selesai?', side: 'incoming', typingAt: 1.2, at: 2 } ] }
  const c = chat.readCartoonChat(raw, 0, 9)
  assert.equal(chat.readCartoonChat(null, 0, 9), null)
  assert.equal(chat.readCartoonChat({ ...raw, end: 0 }, 1, 9), null)
  assert.equal(c.messages[0].sender, 'Bu Maya'); assert.equal(c.messages[1].typingAt, 2)
  const invalid = chat.readCartoonChat({ ...raw, start: -20, end: 999, messages: [null, { text: '' }, { text: 'x'.repeat(300), at: -10, typingAt: 99 }, { text: 'too late', at: 99 }] }, 1, 6)
  assert.equal(invalid.start, 1); assert.equal(invalid.end, 6); assert.equal(invalid.messages.length, 1)
  assert.equal(invalid.messages[0].text.length, 180); assert.equal(invalid.messages[0].typingAt, 1)
  console.log('PASS legacy/null chats, invalid values, bounds, exact text and stable message ordering')
  assert.equal(chat.cartoonChatAt(c, .9), null); assert.equal(chat.cartoonChatAt(c, 8), null)
  assert.equal(chat.cartoonChatAt(c, 1.3).typing.sender, 'Bu Maya')
  assert.deepEqual(chat.cartoonChatAt(c, 2).messages.map(m => m.text), ['Laporan sudah selesai?'])
  assert.equal(chat.cartoonChatAt(c, 5).typing, null)
  assert.equal(chat.cartoonChatAt(c, 6).messages.length, 2)
  assert.equal(chat.cartoonChatAt(c, 1.3).messages.length, 0)
  const timed = chat.retimeCartoonChat(c, 2)
  assert.equal(timed.messages[1].at, 10); assert.equal(timed.start, 2); assert.equal(timed.end, 16)
  const plan = require('./fixtures/cartoon-office-performance.cjs')()
  plan.shots[1].chat = { ...raw, start: 3, end: 6, messages: [{ sender: 'Maya', text: 'Ayo rapat.', typingAt: 3.1, at: 3.6 }] }
  const read = core.readCartoonPlan(plan, 9), retimed = core.retimeCartoonPlan(read, 18)
  assert.equal(retimed.shots[1].chat.messages[0].at, 7.2)
  assert.deepEqual(core.readCartoonPlan(read, 9), read)
  console.log('PASS typing, arrival, end time, backward seeking and whole-plan narration retiming')
  for (const [width, height] of [[360, 640], [640, 360], [1080, 1920], [1920, 1080]])
    for (const mode of ['phone', 'panel']) for (const position of ['left', 'right', 'center']) {
      const l = chat.cartoonChatLayout({ ...c, mode, position }, width, height)
      assert(l.x > 0 && l.x + l.w < width)
      assert(l.y > 0 && l.y + l.h < height * .9, 'caption area stays clear')
    }
  const text = [], canvas = new Proxy({ measureText: value => ({ width: Array.from(value).length * 9 }), fillText: value => text.push(value) }, {
    get(target, name) { return name in target ? target[name] : () => {} }, set(target, name, value) { target[name] = value; return true }
  })
  drawing.drawCartoonChat(canvas, c, 1.5, 360, 640)
  assert(!text.includes('Laporan sudah selesai?'))
  text.length = 0; drawing.drawCartoonChat(canvas, c, 6, 360, 640)
  assert(text.includes('Laporan sudah selesai?')); assert(text.includes('Sebentar lagi, Bu.'))
  text.length = 0; drawing.drawCartoonChat(canvas, c, 1.5, 360, 640)
  assert(!text.includes('Sebentar lagi, Bu.'))
  console.log('PASS portrait/landscape bounds and real overlay drawing reveal messages without future text leaking')
  const demo = core.readCartoonPlan(require('./fixtures/cartoon-chat-ship.cjs')(), 12)
  assert.equal(demo.shots[2].set, 'sea'); assert(demo.sets.find(s => s.id === 'sea').props.some(p => p.id === demo.shots[2].subject && p.kind === 'warship'))
  const cameraCore = await bundle('src/renderer/src/cartoon/camera.ts'), THREE = await import('three')
  const pose = cameraCore.cameraAt(demo, 2, 9.5, 9 / 16, false), prop = demo.sets.find(s => s.id === 'sea').props[0], box = core.cartoonPropBox(prop)
  const camera = new THREE.PerspectiveCamera(pose.fov, 9 / 16, .2, 1000)
  camera.position.fromArray(pose.pos); camera.lookAt(...pose.look); camera.updateMatrixWorld()
  for (const x of [-box.hx, box.hx]) for (const z of [-box.hz, box.hz]) for (const y of [0, box.y1]) {
    const at = new THREE.Vector3(x * prop.scale, y * prop.scale, z * prop.scale).project(camera)
    assert(Math.abs(at.x) < .95 && Math.abs(at.y) < 1, 'the naval example must keep the entire hull and mast in portrait')
  }
  console.log('PASS the actual naval fixture keeps the full ship hull and mast inside portrait framing')
  const values = [{ assetId: 'a', clipId: 'c', shotId: null, note: ' hull ' }, { assetId: 'a', clipId: 'c' }, { assetId: 'b', clipId: 'c', shotId: 'part' }, { assetId: 'z', clipId: 'other' }, null]
  assert.equal(refs.readCartoonReferences(values).length, 3)
  assert.equal(refs.readCartoonReferences(Array.from({ length: 10 }, (_, i) => ({ assetId: 'ref-' + i, clipId: 'c' }))).length, 6)
  assert.equal(refs.cartoonReferencesFor(values, 'c', null)[0].note, ' hull ', 'typing a space must not erase it from the controlled field')
  assert.equal(refs.cartoonReferencesFor(values, 'c', 'part')[0].assetId, 'b')
  assert.equal(refs.cartoonReferencesFor(values, 'missing', null).length, 0)
  console.log('PASS reference limits, deduplication and independent clip/picture scopes')
  console.log('5 chat/reference checks passed; ' + work)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
