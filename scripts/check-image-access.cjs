// Exercise provider failures and request counts without using accounts or generating paid images.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/image-access-'))
let checks = 0
async function check(name, fn) { await fn(); checks++; console.log('PASS ' + name) }
async function main() {
  const outfile = path.join(work, 'image.cjs')
  await esbuild.build({ entryPoints: [path.join(root, 'src/main/services/openaiImage.ts')], outfile, bundle: true, platform: 'node', format: 'cjs', tsconfig: path.join(root, 'tsconfig.node.json'), plugins: [{ name: 'isolate-account', setup(b) {
    b.onLoad({ filter: /src[\\/]main[\\/]secrets\.ts$/ }, () => ({ contents: 'export const getSecret=()=>null', loader: 'js' }))
    b.onLoad({ filter: /src[\\/]main[\\/]settings\.ts$/ }, () => ({ contents: 'export const getSettings=()=>globalThis.__imageSettings', loader: 'js' }))
  } }] })
  const api = require(outfile)
  global.__imageSettings = { imageBaseUrl: 'http://localhost:20128/v1', imageApiModel: 'codex/gpt-image-2.5' }
  const refusal = '[codex/gpt-image-2.5] No account entitled to image generation (ChatGPT Free plans are not supported) (reset after 27s)'
  const generate = () => api.generate('A ship', '9:16', new AbortController().signal)
  await check('403 entitlement refusal gives an actionable message and sends exactly one request', async () => {
    let count = 0
    global.fetch = async () => { count++; return Response.json({ error: { message: refusal } }, { status: 403 }) }
    await assert.rejects(generate(), e => /Plus\/Pro/.test(e.message) && /sambungkan ulang/.test(e.message) && /dashboard/.test(e.message) && !/Free|reset after/.test(e.message))
    assert.equal(count, 1)
  })
  await check('upstream entitlement wrapped in a server error is never retried', async () => {
    let count = 0
    global.fetch = async () => { count++; return Response.json({ detail: refusal }, { status: 502 }) }
    await assert.rejects(generate(), /pemeriksaan akses gambar/)
    assert.equal(count, 1)
  })
  await check('unknown plan is not reported as a Free plan or confirmed lack of paid access', async () => {
    global.fetch = async () => Response.json({ detail: 'No account entitled to image generation' }, { status: 403 })
    await assert.rejects(generate(), e => /Router belum menemukan akun/.test(e.message) && !/Free|belum punya akses/.test(e.message))
  })
  await check('framed models do not retry permission or authentication failures with another name', async () => {
    global.__imageSettings.imageApiModel = 'ag/gemini-fixture-image'
    for (const status of [401, 403]) {
      let count = 0
      global.fetch = async () => { count++; return Response.json({ detail: status === 401 ? 'invalid api key' : refusal }, { status }) }
      await assert.rejects(generate(), status === 401 ? /menolak kuncinya/ : /pemeriksaan akses gambar/)
      assert.equal(count, 1)
    }
  })
  await check('unsupported framed names still fall back to the chosen model', async () => {
    const calls = []
    global.fetch = async (_url, init) => { const body = JSON.parse(init.body); calls.push(body); return calls.length === 1 ? Response.json({ detail: 'unknown model' }, { status: 404 }) : Response.json({ data: [{ b64_json: 'iVBORw==' }] }) }
    const result = await generate()
    assert.equal(result.contentType, 'image/png')
    assert.equal(calls.length, 2)
    assert.equal(calls[0].model, 'ag/gemini-fixture-image-9x16')
    assert.equal(calls[1].model, 'ag/gemini-fixture-image')
  })
  await check('a connection test uses only an invalid model and discloses that generation access is untested', async () => {
    const calls = []
    global.fetch = async (url, init) => {
      calls.push([url, init])
      if (init.method === 'POST') { assert.equal(JSON.parse(init.body).model, 'bang-story-key-check'); return Response.json({ detail: 'unknown model' }, { status: 400 }) }
      if (url.includes('/models/info')) return Response.json({ name: 'Fixture', capabilities: [] })
      return Response.json({ data: [{ id: 'codex/gpt-image-2.5' }] })
    }
    const result = await api.testEndpoint()
    assert.equal(result.ok, true)
    assert.match(result.message, /Akses generasi akun belum diuji/)
    assert.equal(calls.filter(([, init]) => init.method === 'POST').length, 1)
  })
  console.log(`${checks} image access checks passed; no network or real accounts used`)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
