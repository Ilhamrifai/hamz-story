// Installer contract checks use fake Python processes; no packages or accounts are touched.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const { EventEmitter } = require('node:events')
const esbuild = require('esbuild')

async function main() {
  const repo = path.resolve(__dirname, '..')
  fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
  const work = fs.mkdtempSync(path.join(repo, 'tmp/flow-runtime-'))
  const base = path.join(work, 'python-base')
  const stale = path.join(work, 'stale-python')
  const pathPython = path.join(work, 'python3')
  for (const file of [base, stale, pathPython]) fs.writeFileSync(file, '')
  const settings = { gflowPython: base, gflowProfile: 'test' }
  let mode = 'ok'
  let calls = []
  let data
  const originalLoad = Module._load
  const originalPath = process.env.PATH
  process.env.PATH = work
  Module._load = function(name, ...args) {
    if (name === 'electron') return { app: { isPackaged: false, getAppPath: () => repo } }
    if (name === 'node:child_process') return { execFile(exe, argv, options, callback) {
      calls.push({ exe, argv, options })
      const child = new EventEmitter()
      child.stdin = new EventEmitter()
      child.stdin.end = () => {}
      setImmediate(() => {
        if (exe === stale) return callback({ code: 'ENOENT' }, '')
        if (argv.includes('-c')) return callback(mode !== 'no-python' && [base, pathPython].includes(exe) ? null : { code: 1 }, '')
        if (argv.includes('venv')) {
          if (mode === 'venv-fail') return callback({ code: 1 }, '')
          const file = path.join(data, 'tools/flow-skill/runtime', runtimeRelative)
          fs.mkdirSync(path.dirname(file), { recursive: true })
          fs.writeFileSync(file, '')
        }
        if (argv.includes('pip') && mode === 'pip-fail') return callback({ code: 1 }, '')
        callback(null, argv.some(arg => arg.endsWith('bridge.py')) ? JSON.stringify({ ok: mode !== 'doctor-fail', error: 'dependencies' }) : '')
      })
      return child
    }}
    return originalLoad.call(this, name, ...args)
  }
  let runtimeRelative
  global.__flowRuntimeSettings = settings
  try {
    for (const [platform, arch] of [['darwin', 'arm64'], ['darwin', 'x64'], ['win32', 'x64'], ['linux', 'x64'], ['win32', 'arm64']]) {
      const built = path.join(work, `${platform}-${arch}.cjs`)
      await esbuild.build({
        entryPoints: [path.join(repo, 'src/main/services/flowSkill.ts')], outfile: built,
        bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'ffmpeg-static'],
        tsconfig: path.join(repo, 'tsconfig.node.json'),
        define: { 'process.platform': JSON.stringify(platform), 'process.arch': JSON.stringify(arch) },
        plugins: [{ name: 'isolated-runtime', setup(build) {
          build.onLoad({ filter: /src[\\/]main[\\/]settings\.ts$/ }, () => ({ contents: 'export const getSettings = () => globalThis.__flowRuntimeSettings', loader: 'js' }))
          build.onLoad({ filter: /src[\\/]main[\\/]paths\.ts$/ }, () => ({ contents: 'export const dataDir = () => globalThis.__flowRuntimeData; export const binPath = p => p', loader: 'js' }))
        }}]
      })
      const service = require(built)
      calls = []
      if (platform === 'linux' || arch === 'arm64' && platform === 'win32') {
        await assert.rejects(service.installSkill(), /Windows x64 dan macOS/)
        assert.equal(calls.length, 0)
        continue
      }
      runtimeRelative = platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'
      for (mode of ['ok', 'venv-fail', 'pip-fail', 'doctor-fail', 'no-python']) {
        data = path.join(work, `${platform}-${arch}-${mode}`)
        global.__flowRuntimeData = data
        settings.gflowPython = mode === 'no-python' || platform === 'darwin' ? stale : base
        calls = []
        if (mode === 'ok') {
          await service.installSkill()
          const pip = calls.find(call => call.argv.includes('pip'))
          assert.equal(pip.exe, path.join(data, 'tools/flow-skill/runtime', runtimeRelative))
          assert.equal(path.basename(pip.argv.at(-1)), platform === 'darwin' ? 'requirements-mac.lock' : 'requirements-win.lock')
          for (const flag of ['-I', '--isolated', '--require-hashes', '--only-binary=:all:']) assert(pip.argv.includes(flag))
          assert(!pip.options.shell)
          assert.equal(pip.options.env.BANG_STORY_FLOW_HOME, path.join(data, 'tools/flow-skill/profiles/test'))
          if (platform === 'darwin') assert(calls.some(call => call.exe === pathPython))
        } else {
          const errors = { 'venv-fail': /Folder runtime Python/, 'pip-fail': /hash tidak cocok/, 'doctor-fail': /Runtime Flow belum siap/, 'no-python': /Python 3.10–3.14/ }
          await assert.rejects(service.installSkill(), errors[mode])
          if (mode === 'no-python') assert(!calls.some(call => call.argv.includes('venv')))
          if (mode === 'venv-fail') assert(!calls.some(call => call.argv.includes('pip')))
          if (mode === 'pip-fail') assert(!calls.some(call => call.argv.some(arg => arg.endsWith('bridge.py'))))
        }
      }
      console.log(`FLOW_RUNTIME ${platform} ${arch}: installer paths, stale Python fallback, hashed wheels and failure guards passed`)
    }
  } finally {
    Module._load = originalLoad
    if (originalPath === undefined) delete process.env.PATH
    else process.env.PATH = originalPath
    delete global.__flowRuntimeSettings
    delete global.__flowRuntimeData
    fs.rmSync(work, { recursive: true, force: true })
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
