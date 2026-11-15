const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..'), work = fs.mkdtempSync(path.join(repo, 'tmp', 'cartoon-vessels-'))
async function bundle(file) {
  const out = path.join(work, path.basename(file) + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, file)], outfile: out, bundle: true, platform: 'node', format: 'cjs', tsconfig: path.join(repo, 'tsconfig.node.json') })
  return require(out)
}
const near = (a, b) => assert(Math.abs(a - b) < 1e-6, `${a} != ${b}`)
async function main() {
  const core = await bundle('src/shared/cartoon.ts'), vessels = await bundle('src/shared/cartoonVessels.ts'), towing = await bundle('src/shared/cartoonTow.ts')
  const cameraCore = await bundle('src/renderer/src/cartoon/camera.ts'), THREE = await import('three')
  const raw = require('./fixtures/cartoon-towing.cjs')(), read = core.readCartoonPlan(raw, 12)
  const { plan, designs } = vessels.keepVesselDesigns(read, [], 'demo')
  assert.equal(designs.length, 2)
  assert.deepEqual(core.readCartoonPlan(plan, 12), plan)
  const tug = plan.sets[0].props[1], cargo = plan.sets[0].props[0]
  for (const props of [plan.sets[1].props, plan.sets[2].props]) for (const p of props) {
    const original = p.kind === 'tugboat' ? tug : cargo
    assert.equal(p.color, original.color); assert.equal(p.scale, original.scale); assert.equal(p.vesselSeed, original.vesselSeed)
  }
  const again = vessels.keepVesselDesigns(core.readCartoonPlan(raw, 12), designs, 'another-project').plan
  assert.deepEqual(again, plan, 'saved design wins over future model colour/scale drift and survives project duplication')
  const twins = core.readCartoonPlan(raw, 12); twins.sets[1].props[0].vesselId = 'second-tug'
  assert.equal(vessels.keepVesselDesigns(twins, designs, 'demo').designs.length, 3)
  assert.throws(() => vessels.keepVesselDesigns(read, Array.from({length:32},(_,i)=>({...designs[0],id:'saved-'+i})), 'demo'), /32 desain/)
  assert(vessels.vesselFogRange(160,25,300).near >= 128)
  assert(vessels.vesselFogRange(160,25,300).far > 160)
  console.log('PASS vessel identity, deterministic containers, scale/colour preservation and distinct explicit ships')
  for (const kind of vessels.VESSEL_KINDS) for (const band of ['upper', 'lower']) {
    const mesh = vessels.vesselHullData(kind, band), edges = new Map(), p = mesh.positions
    assert(p.every(Number.isFinite)); assert(mesh.uvs.every(Number.isFinite)); assert.equal(mesh.uvs.length, p.length / 3 * 2)
    let volume = 0
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const [a, b, c] = mesh.indices.slice(i, i + 3)
      assert(a >= 0 && a < p.length / 3 && b < p.length / 3 && c < p.length / 3)
      const A = new THREE.Vector3().fromArray(p, a * 3), B = new THREE.Vector3().fromArray(p, b * 3), C = new THREE.Vector3().fromArray(p, c * 3)
      assert(new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A)).length() > 1e-8)
      volume += A.dot(new THREE.Vector3().crossVectors(B, C)) / 6
      for (const [x, y] of [[a,b],[b,c],[c,a]]) { const key = [x,y].sort((a,b)=>a-b).join(':'); edges.set(key,(edges.get(key)||0)+1) }
    }
    assert(volume > 0, `${kind}/${band} has outward winding`)
    assert([...edges.values()].every(n => n === 2), 'hull has no open seams')
    const last = p.filter((_, i) => i % 3 === 0 && Math.abs(p[i+2]-.5)<1e-6)
    assert(Math.max(...last.map(Math.abs)) < .1, 'bow tapers instead of ending in a ball or box')
  }
  console.log('PASS closed hull mesh, outward normals, finite UVs, tapered bow and separate waterline paint bands')
  for (const p of [tug, cargo]) {
    const parts = vessels.vesselParts(p), hulls = parts.filter(p=>p.shape==='vesselHull')
    assert.equal(hulls.length, 2); assert(parts.some(p=>p.inner)); assert(parts.length < 1000)
    const bounds = core.cartoonPropBox(p), box = new THREE.Box3()
    for (const part of parts) {
      const geo = part.shape === 'vesselHull' ? (()=>{const d=vessels.vesselHullData(part.hull,part.band);return new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(d.positions,3))})()
        : part.shape === 'ring' ? new THREE.BoxGeometry(1,1,1) : new THREE.BoxGeometry(1,1,1)
      geo.computeBoundingBox()
      const q = part.rotation ? new THREE.Quaternion(...part.rotation) : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),part.tilt*Math.PI/180)
      box.union(geo.boundingBox.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(part.x,part.y,part.z),q,new THREE.Vector3(part.w,part.h,part.d))))
      geo.dispose()
    }
    assert(box.min.x >= -bounds.hx-.03 && box.max.x <= bounds.hx+.03, p.kind+' width')
    assert(box.min.z >= -bounds.hz-.03 && box.max.z <= bounds.hz+.03, p.kind+' length')
    assert(box.min.y >= bounds.y0-.03 && box.max.y <= bounds.y1+.03, p.kind+' height')
    if (p.kind==='tugboat') assert(parts.filter(p=>p.shape==='ring').length >= 10)
  }
  console.log('PASS rendered hull, tyres, winch, rails, bridge and containers stay within shared camera bounds')
  const shot = plan.shots[0], link = shot.tows[0]
  assert.equal(towing.cartoonTowAt(plan,shot,link,-1),null);assert.equal(towing.cartoonTowAt(plan,shot,link,4),null)
  for (const t of [0,.5,2,3.9]) {
    const points=towing.cartoonTowAt(plan,shot,link,t), a=towing.vesselAttachment(tug,shot,t,'stern'), b=towing.vesselAttachment(cargo,shot,t,'bow')
    assert.deepEqual(points[0],a);assert.deepEqual(points.at(-1),b)
    assert(points.every(p=>p[1]>=.12)); assert(points[12][1] < (a[1]+b[1])/2)
    assert.deepEqual(towing.cartoonTowAt(plan,shot,link,t),points)
  }
  const timed=core.retimeCartoonPlan(plan,24);near(timed.shots[0].tows[0].end,8)
  const bad=require('./fixtures/cartoon-towing.cjs')();bad.shots[0].tows=[{...link,to:'missing'},{...link,to:'tug'},{...link,start:5,end:1}]
  assert.equal(core.readCartoonPlan(bad,12).shots[0].tows.length,0)
  const turned={...tug,yaw:90}; const at=towing.vesselAttachment(turned,{...shot,changes:[]},0,'stern')
  near(at[0],tug.x-4*tug.scale);near(at[2],tug.z)
  const deformed = {...shot,changes:[{...shot.changes[1],fromLift:-2,toLift:-2,fromTilt:12,toTilt:12,fromHeight:1.3,toHeight:1.3,fromScale:1.1,toScale:1.1}]}
  assert.deepEqual(towing.cartoonTowAt(plan,deformed,link,2)[0],towing.vesselAttachment(tug,deformed,2,'stern'),'a submerged fitting must not detach from its towline')
  console.log('PASS moving tow endpoints, flexible sag, water clearance, yaw, retime and invalid-link rejection')
  for (const aspect of [9/16,16/9]) for (const angle of [0,35,75,140,180]) for (const t of [.1,2,3.9]) {
    const s={...shot,angle}; const p={...plan,shots:[s,...plan.shots.slice(1)]}
    const pose=cameraCore.cameraAt(p,0,t,aspect,false), camera=new THREE.PerspectiveCamera(pose.fov,aspect,.2,1000)
    camera.position.fromArray(pose.pos);camera.lookAt(...pose.look);camera.updateMatrixWorld()
    for (const prop of p.sets[0].props) {
      const b=core.cartoonPropBox(prop)
      for(const x of[-b.hx,b.hx])for(const z of[-b.hz,b.hz])for(const y of[b.y0,b.y1]) {
        const v=towing.vesselPointAt(prop,s,t,[x,y,z]),screen=new THREE.Vector3(...v).project(camera)
        assert(Math.abs(screen.x)<1 && Math.abs(screen.y)<1,`both vessels in ${aspect} at angle ${angle}, ${t}: ${screen.x},${screen.y}`)
      }
    }
  }
  console.log('PASS portrait/landscape wide shots retain both linked ships across angles and travel')
  fs.writeFileSync(path.join(work,'plan.json'),JSON.stringify(plan,null,2))
  console.log('5 vessel checks passed; '+work)
}
main().catch(error=>{console.error(error);process.exitCode=1})
