/* Anthropic protocol regressions use an in-memory API, never a real key or paid model. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/claude-check-'))
const fixtureKey = 'sk-ant-fixture-only-not-a-real-key'
let checks = 0
let calls = []
let handler
const originalFetch = global.fetch
global.__claudeKey = p => { assert.equal(p, 'anthropic'); return fixtureKey }
global.__claudeSettings = { llmProvider: 'anthropic', llmModels: { anthropic: 'claude-fixture' } }
global.fetch = async (url, init = {}) => {
  assert.equal(new URL(url).origin, 'https://api.anthropic.com')
  assert.equal(init.redirect, 'error')
  assert.equal(init.headers['anthropic-version'], '2023-06-01')
  assert.equal(init.headers.Authorization, undefined)
  calls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null })
  return handler(calls.at(-1))
}
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
function stream(events, finalNewline = true) {
  const text = events.map(event => 'data: ' + JSON.stringify(event)).join('\n\n') + (finalNewline ? '\n\n' : '')
  const bytes = new TextEncoder().encode(text)
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close() } }), { headers: { 'content-type': 'text/event-stream' } })
}
const textEvents = (reason = 'end_turn') => [
  { type: 'message_start', message: { content: [] } }, { type: 'ping' },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"title":"Laut 🌊"}' } },
  { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: reason } }, { type: 'message_stop' }
]
const req = { system: 'Write a story.', prompt: 'Marine science', name: 'story_result', schema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'], additionalProperties: false } }
async function check(name, test) { calls = []; await test(); checks++; console.log('PASS ' + name) }
async function bundle(entry, file) {
  const outfile = path.join(work, file + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'), plugins: [{ name: 'isolated-config', setup(b) {
    b.onLoad({ filter: /src[\\/]main[\\/]secrets\.ts$/ }, () => ({ contents: "export const getSecret = p => globalThis.__claudeKey(p); export const PROVIDER_NAMES = {anthropic:'Claude (Anthropic)'}", loader: 'js' }))
    b.onLoad({ filter: /src[\\/]main[\\/]settings\.ts$/ }, () => ({ contents: 'export const getSettings = () => globalThis.__claudeSettings;export const readCache=()=>null;export const writeCache=()=>Date.now()', loader: 'js' }))
    b.onLoad({ filter: /src[\\/]main[\\/]services[\\/](gemini|elevenlabs|openaiImage)\.ts$/ }, () => ({ contents: 'export const listModels=()=>{throw Error("Wrong provider")};export const testKey=listModels;export const generateJson=listModels', loader: 'js' }))
  } }] })
  return require(outfile)
}
async function main() {
  const claude = await bundle('src/main/services/anthropic.ts', 'anthropic')
  await check('model discovery uses the supplied Anthropic key, paginates and filters non-Claude IDs', async () => {
    global.__claudeKey = () => { throw Error('Stored key must not be read for override') }
    handler = call => { assert.equal(call.init.headers['x-api-key'], 'override-fixture'); return json(call.url.includes('after_id=') ? { data: [{ id: 'claude-second', display_name: 'Second' }], has_more: false } : { data: [{ id: 'claude-first', display_name: 'First', max_input_tokens: 200000 }, { id: 'other' }], has_more: true, last_id: 'claude-first' }) }
    const models = await claude.listModels('override-fixture')
    assert.equal(models.length, 2); assert.equal(models[0].contextLength, 200000); assert.ok(calls[1].url.includes('after_id=claude-first'))
    assert.ok(calls.every(c => c.init.method === undefined))
    global.__claudeKey = p => { assert.equal(p, 'anthropic'); return fixtureKey }
  })
  await check('testing a key only lists models; rejected keys and empty catalogs are reported accurately', async () => {
    handler = () => json({ data: [{ id: 'claude-fixture' }], has_more: false })
    assert.equal((await claude.testKey()).ok, true)
    assert.ok(calls.every(c => !c.url.endsWith('/messages')))
    handler = () => json({ error: { message: fixtureKey } }, 401)
    const failed = await claude.testKey()
    assert.equal(failed.ok, false); assert.ok(!failed.message.includes(fixtureKey))
    handler = () => json({ data: [], has_more: false })
    assert.equal((await claude.testKey()).ok, false)
  })
  await check('structured generation sends native Messages fields and parses fragmented UTF-8 SSE', async () => {
    handler = call => {
      assert.equal(call.url, 'https://api.anthropic.com/v1/messages')
      assert.equal(call.init.headers['x-api-key'], fixtureKey)
      assert.equal(call.body.stream, true); assert.equal(call.body.max_tokens, 8192)
      assert.deepEqual(call.body.output_config.format.schema, req.schema)
      assert.ok(call.body.system.includes('Write a story.')); assert.equal(call.body.messages[0].role, 'user')
      assert.equal(call.body.response_format, undefined)
      return stream(textEvents(), false)
    }
    assert.deepEqual(await claude.generateJson('claude-fixture', req), { title: 'Laut 🌊' })
    assert.equal(calls.length, 1)
  })
  await check('older models fall back from output_config to a forced tool and collect JSON argument fragments', async () => {
    handler = call => {
      if (call.body.output_config) return json({ error: { message: 'output_config is not supported by this model' } }, 400)
      assert.equal(call.body.tool_choice.name, req.name); assert.deepEqual(call.body.tools[0].input_schema, req.schema)
      return stream([
        { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
        { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', name: req.name, input: {} } },
        { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"title":' } },
        { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '"Tool result"}' } },
        { type: 'message_delta', delta: { stop_reason: 'tool_use' } }, { type: 'message_stop' }
      ])
    }
    assert.deepEqual(await claude.generateJson('claude-fixture', req), { title: 'Tool result' })
    assert.equal(calls.length, 2)
  })
  await check('plain Messages JSON is accepted, while token truncation and model refusals do not trigger retries', async () => {
    handler = () => json({ content: [{ type: 'text', text: '{"title":"Plain response"}' }], stop_reason: 'end_turn' })
    assert.deepEqual(await claude.generateJson('claude-fixture', req), { title: 'Plain response' })
    for (const reason of ['max_tokens', 'refusal']) {
      calls = []; handler = () => stream(textEvents(reason))
      await assert.rejects(claude.generateJson('claude-fixture', req), reason === 'max_tokens' ? /terpotong/ : /menolak/)
      assert.equal(calls.length, 1)
    }
  })
  await check('animation receives a larger output budget, legacy caps remain valid, and truncation is distinct from billing', async () => {
    const llm = await bundle('src/main/services/llm.ts', 'llm-budget')
    handler = call => { assert.equal(call.body.max_tokens, 16384); return stream(textEvents()) }
    assert.deepEqual(await llm.generateJson({ ...req, name: 'canvas_animation', maxOutputTokens: 16384 }), { title: 'Laut 🌊' })
    for (const [model, cap] of [['claude-3-opus-20240229', 4096], ['claude-3-5-sonnet-20241022', 8192]]) {
      handler = call => { assert.equal(call.body.max_tokens, cap); return stream(textEvents()) }
      await claude.generateJson(model, { ...req, maxOutputTokens: 16384 })
    }
    calls = []
    handler = () => stream(textEvents('max_tokens'))
    await assert.rejects(claude.generateJson('claude-fixture', { ...req, maxOutputTokens: 16384 }), e => e.code === 'LLM_OUTPUT_LIMIT' && /16.384/.test(e.message) && /bukan pesan saldo habis/.test(e.message) && !/durasi video lebih pendek/.test(e.message))
    assert.equal(calls.length, 1)
  })
  await check('auth, quota and missing-model errors do not retry or expose credentials', async () => {
    for (const status of [400, 401, 403, 404, 429, 500]) {
      calls = []; handler = () => json({ error: { message: 'Credit balance too low: ' + fixtureKey } }, status)
      await assert.rejects(claude.generateJson('claude-fixture', req), error => !error.message.includes(fixtureKey))
      assert.equal(calls.length, 1)
    }
  })
  await check('broken streams and SSE errors cannot become a usable script', async () => {
    for (const events of [textEvents().slice(0, -1), [{ type: 'error', error: { message: fixtureKey } }]]) {
      calls = []; handler = () => stream(events)
      await assert.rejects(claude.generateJson('claude-fixture', req), error => !error.message.includes(fixtureKey))
      assert.equal(calls.length, 1)
    }
  })
  await check('missing keys block network access and cancellation is preserved', async () => {
    global.__claudeKey = () => null
    await assert.rejects(claude.generateJson('claude-fixture', req), /belum diatur/)
    assert.equal(calls.length, 0)
    global.__claudeKey = () => fixtureKey
    const controller = new AbortController()
    handler = call => new Promise((_, reject) => { call.init.signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true }); controller.abort() })
    await assert.rejects(claude.generateJson('claude-fixture', { ...req, signal: controller.signal }), /dibatalkan/)
    assert.equal(calls.length, 1)
  })
  await check('LLM entry points route Claude generation, model discovery and key tests to Anthropic', async () => {
    const llm = await bundle('src/main/services/llm.ts', 'llm')
    handler = call => call.url.includes('/models?') ? json({ data: [{ id: 'claude-fixture' }], has_more: false }) : stream(textEvents())
    assert.deepEqual(await llm.generateJson(req), { title: 'Laut 🌊' })
    assert.equal((await llm.listModels('anthropic', true)).models[0].id, 'claude-fixture')
    assert.equal((await llm.testLlm('anthropic')).ok, true)
    assert.equal(calls.length, 3)
  })
  console.log(`${checks} Claude checks passed. Artifacts: ${work}`)
}
main().catch(e => { console.error(e); process.exitCode = 1 }).finally(() => { global.fetch = originalFetch })
