/* Exercise the production folder migration against isolated fake drives. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')
const esbuild = require('esbuild')

async function main() {
  const workspace = path.resolve(__dirname, '..')
  const work = fs.mkdtempSync(path.join(workspace, 'tmp', 'storage-check-'))
  const bundle = path.join(work, 'paths.cjs')
  await esbuild.build({ entryPoints: [path.join(workspace, 'src/main/paths.ts')], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] })
  let root
  let failCopy = false
  let packaged = false
  const originalLoad = Module._load
  const originalOverride = process.env.STUDIO_USER_DATA
  delete process.env.STUDIO_USER_DATA
  const mapped = p => {
    // The workspace can share F: with the simulated target; fixture paths must not be mapped twice.
    if (p === work || p.startsWith(work + path.sep)) return p
    if (/^F:[\\/]/i.test(p)) return path.join(root, 'ssd', p.slice(3))
    if (/^D:[\\/]Bang Story(?:[\\/]|$)/i.test(p)) return path.join(root, 'old-drive', p.slice(3))
    return p
  }
  Module._load = function(name, ...rest) {
    if (name === 'electron') return { app: { get isPackaged() { return packaged }, getPath: () => path.join(root, 'profile') } }
    if (name === 'node:fs') return {
      ...fs,
      existsSync: p => fs.existsSync(mapped(p)),
      mkdirSync: (p, opts) => fs.mkdirSync(mapped(p), opts),
      mkdtempSync: p => fs.mkdtempSync(mapped(p)),
      renameSync: (a, b) => fs.renameSync(mapped(a), mapped(b)),
      cpSync(a, b, opts) {
        if (failCopy && path.basename(a) === 'projects') throw new Error('simulated disk failure')
        return fs.cpSync(mapped(a), mapped(b), opts)
      }
    }
    return originalLoad.call(this, name, ...rest)
  }
  const next = (name, ssd = true) => {
    root = path.join(work, name)
    fs.mkdirSync(path.join(root, 'profile'), { recursive: true })
    if (ssd) fs.mkdirSync(path.join(root, 'ssd'))
  }
  const put = (file, content) => {
    const dest = mapped(file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, content)
  }
  try {
    const storage = require(bundle)
    next('prefer-old-data')
    put('D:\\Bang Story\\studio.db', 'current database')
    put(path.join(root, 'profile', 'studio.db'), 'stale database')
    put(path.join(root, 'profile', 'Local State'), 'keep encryption profile')
    for (const folder of ['projects', 'models', 'tools', 'tmp', 'exports', 'style-refs']) put(`D:\\Bang Story\\${folder}\\sample.bin`, folder)
    storage.prepareDataFolder()
    assert.equal(storage.dataDir(), 'F:\\Bang Story')
    assert.equal(fs.readFileSync(mapped(storage.dbPath()), 'utf8'), 'current database')
    for (const folder of ['projects', 'models', 'tools', 'tmp', 'exports', 'style-refs']) assert.equal(fs.readFileSync(mapped(`F:\\Bang Story\\${folder}\\sample.bin`), 'utf8'), folder)
    assert.ok(fs.existsSync(mapped('D:\\Bang Story\\studio.db')))
    assert.equal(fs.readFileSync(path.join(root, 'profile', 'Local State'), 'utf8'), 'keep encryption profile')
    put('D:\\Bang Story\\studio.db', 'do not recopy stale original')
    storage.prepareDataFolder()
    assert.equal(fs.readFileSync(mapped(storage.dbPath()), 'utf8'), 'current database')
    assert.equal(storage.assetAbsPath('p', 'images/a.png'), 'F:\\Bang Story\\projects\\p\\images\\a.png')

    next('profile-fallback')
    put(path.join(root, 'profile', 'studio.db'), 'profile data')
    storage.prepareDataFolder()
    assert.equal(fs.readFileSync(mapped(storage.dbPath()), 'utf8'), 'profile data')

    next('partial-copy')
    put('D:\\Bang Story\\studio.db', 'original survives')
    put('D:\\Bang Story\\projects\\sample.bin', 'original asset')
    failCopy = true
    assert.throws(() => storage.prepareDataFolder(), /simulated disk failure/)
    failCopy = false
    assert.ok(!fs.existsSync(mapped('F:\\Bang Story')))
    assert.equal(fs.readFileSync(mapped('D:\\Bang Story\\studio.db'), 'utf8'), 'original survives')

    next('existing-unrecognized-folder')
    put('F:\\Bang Story\\personal.txt', 'never overwrite')
    assert.throws(() => storage.prepareDataFolder(), /belum berisi database/)
    assert.equal(fs.readFileSync(mapped('F:\\Bang Story\\personal.txt'), 'utf8'), 'never overwrite')

    next('ssd-unavailable', false)
    assert.throws(() => storage.prepareDataFolder(), /ENOENT/)
    assert.ok(!fs.existsSync(mapped('D:\\Bang Story')))

    next('dev-override')
    process.env.STUDIO_USER_DATA = path.join(root, 'profile')
    storage.prepareDataFolder()
    assert.equal(storage.dataDir(), path.join(root, 'profile'))
    assert.ok(!fs.existsSync(mapped('F:\\Bang Story')))
    packaged = true
    assert.equal(storage.dataDir(), 'F:\\Bang Story')
    console.log('Storage checks passed: preferred source, assets/tools/tmp/exports, retained originals/encryption profile, restart, atomic publication, collision refusal, absent SSD and dev isolation.')
    console.log('Test artifacts: ' + work)
  } finally {
    Module._load = originalLoad
    if (originalOverride === undefined) delete process.env.STUDIO_USER_DATA
    else process.env.STUDIO_USER_DATA = originalOverride
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
