const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild')
const root=path.resolve(__dirname,'..'),work=fs.mkdtempSync(path.join(root,'tmp','motion-scene-check-'))
const fixture=require('./fixtures/cutout-scene.cjs')
let checks=0
async function check(name,fn){await fn();checks++;console.log('PASS '+name)}
async function main(){
  const out=path.join(work,'shared.cjs')
  await esbuild.build({entryPoints:[path.join(root,'src/shared/motionScene.ts')],outfile:out,bundle:true,platform:'node',format:'cjs'})
  const core=require(out),scene=fixture()
  await check('scene data rejects cycles, missing parents, non-finite values and unsafe colors',()=>{
    assert.equal(core.readMotionScene(scene).layers.length,11)
    for(const mutate of [s=>s.layers[0].parentId='tree',s=>s.layers[2].parentId='missing',s=>s.layers[0].transform.scaleX=NaN,s=>s.background='url(https://example.com)',s=>s.layers[8].tracks[0].keys[1].time=31,s=>s.layers[1].id='world',s=>s.layers[0].mask={},s=>s.layers[0].tracks.push({property:'x',keys:[]})]){
      const s=structuredClone(scene);mutate(s);assert.throws(()=>core.readMotionScene(s))
    }
  })
  function context(){const c={globalAlpha:1,trace:[],stack:[],save(){this.stack.push(this.globalAlpha);this.trace.push(['save'])},restore(){this.globalAlpha=this.stack.pop();this.trace.push(['restore'])},measureText(t){return{width:t.length*20}}};for(const name of ['scale','translate','rotate','fillRect','beginPath','rect','ellipse','moveTo','lineTo','fill','stroke','clip','fillText'])c[name]=function(...args){this.trace.push([name,...args])};return c}
  function draw(s,t){const c=context();core.drawMotionScene(c,s,t,360,640);assert.equal(c.stack.length,0);assert.equal(c.globalAlpha,1);return c.trace}
  await check('random seeks are deterministic and generated render code has the same drawing operations',()=>{
    const before=draw(scene,12)
    draw(scene,28);draw(scene,0)
    assert.deepEqual(draw(scene,12),before)
    const c=context();new Function('ctx','t','w','h','duration',core.motionSceneCode(scene))(c,12,360,640,30)
    assert.deepEqual(c.trace,before)
    assert(core.motionSceneCode(scene).length<40000)
  })
  await check('trim reveal follows path length, retains endpoints and holds final pose',()=>{
    const s={...structuredClone(scene),layers:[structuredClone(scene.layers[8])]};s.layers[0].parentId=null;s.layers[0].shape.points=[{x:0,y:0},{x:100,y:0},{x:100,y:100}];s.layers[0].tracks=[{property:'reveal',keys:[{time:0,value:0,easing:'linear'},{time:10,value:1,easing:'linear'}]}]
    assert.deepEqual(draw(s,0).filter(c=>c[0]==='lineTo'),[])
    assert.deepEqual(draw(s,2.5).filter(c=>c[0]==='lineTo'),[['lineTo',50,0]])
    assert.deepEqual(draw(s,7.5).filter(c=>c[0]==='lineTo'),[['lineTo',100,0],['lineTo',100,50]])
    assert.deepEqual(draw(s,10),draw(s,30))
  })
  await check('parent transforms and clipping are nested before children and restored before siblings',()=>{
    const s=structuredClone(scene);s.layers[2].mask={x:-200,y:-350,width:400,height:400}
    const trace=draw(s,0),i=trace.findIndex(c=>c[0]==='clip')
    assert(i>0);assert(trace.slice(i+1).some(c=>c[0]==='translate'&&c[1]===-15&&c[2]===-160))
    assert(trace.some(c=>c[0]==='translate'&&c[1]===500&&c[2]===s.height*.4))
  })
  console.log(`${checks} motion scene checks passed; ${work}`)
}
main().catch(e=>{console.error(e);process.exitCode=1})
