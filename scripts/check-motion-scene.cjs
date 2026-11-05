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
  function context(){const c={globalAlpha:1,trace:[],stack:[],save(){this.stack.push(this.globalAlpha);this.trace.push(['save'])},restore(){this.globalAlpha=this.stack.pop();this.trace.push(['restore'])},measureText(t){return{width:t.length*20}}};for(const name of ['scale','translate','rotate','fillRect','beginPath','rect','ellipse','moveTo','lineTo','bezierCurveTo','quadraticCurveTo','closePath','fill','stroke','clip','fillText'])c[name]=function(...args){this.trace.push([name,...args])};return c}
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
  await check('retiming preserves values, hierarchy and easing while fitting fractional narration duration',()=>{
    const s=fixture(18.292),before=structuredClone(s),next=core.retimeMotionScene(s,21.148)
    assert.deepEqual(s,before);assert.equal(next.duration,21.148)
    for(let i=0;i<s.layers.length;i++)for(let j=0;j<s.layers[i].tracks.length;j++){
      const old=s.layers[i].tracks[j],track=next.layers[i].tracks[j]
      assert.deepEqual(track.keys.map(k=>[k.value,k.easing]),old.keys.map(k=>[k.value,k.easing]))
      for(let k=0;k<old.keys.length;k++)assert(Math.abs(track.keys[k].time-old.keys[k].time*21.148/18.292)<1e-10)
    }
    assert.deepEqual(next.layers.map(l=>[l.parentId,l.shape,l.transform]),s.layers.map(l=>[l.parentId,l.shape,l.transform]))
    for(const duration of [0,NaN,Infinity,60.1])assert.throws(()=>core.retimeMotionScene(s,duration))
  })
  const detailed=require('./fixtures/illustrated-scene.cjs')()
  await check('compound illustrations retain colored detail, cubic/quadratic curves and identical preview/render operations',()=>{
    const valid=core.readMotionScene(detailed),trace=draw(valid,9)
    assert(trace.some(t=>t[0]==='bezierCurveTo'));assert(trace.some(t=>t[0]==='quadraticCurveTo'));assert(trace.some(t=>t[0]==='closePath'))
    const c=context();new Function('ctx','t','w','h','duration',core.motionSceneCode(valid))(c,9,360,640,valid.duration)
    assert.deepEqual(c.trace,trace);draw(valid,0);assert.deepEqual(draw(valid,9),trace)
    assert.equal(core.retimeMotionScene(valid,30).layers.find(l=>l.id==='head').shape.elements.length,16)
  })
  await check('compound drawings reject malformed commands, hidden geometry, unsafe fills and unbounded complexity',()=>{
    for(const mutate of [
      e=>e.kind='image',e=>e.fill='url(https://example.com)',e=>e.path[0].op='A',e=>e.path[0].values=[0],
      e=>e.path[0].values=[NaN,0],e=>e.path[0].values=[7000,0],e=>e.path[0].op='L',e=>e.path=Array(49).fill(e.path[0])
    ]){const s=structuredClone(detailed),e=s.layers.find(l=>l.id==='head').shape.elements.find(e=>e.kind==='path');mutate(e);assert.throws(()=>core.readMotionScene(s))}
    for(const mode of ['empty','too-many','hidden']){const s=structuredClone(detailed),l=s.layers.find(l=>l.id==='head');if(mode==='empty')l.shape.elements=[];if(mode==='too-many')l.shape.elements=Array(33).fill(l.shape.elements[0]);if(mode==='hidden')l.shape.kind='rect';assert.throws(()=>core.readMotionScene(s))}
    const large=structuredClone(detailed)
    for(let i=0;i<8;i++){const l=structuredClone(detailed.layers.find(l=>l.id==='head'));l.id='copy'+i;large.layers.push(l)}
    assert(JSON.stringify(large).length>28000);assert(core.motionSceneCode(large).length>40000);assert(core.motionSceneCode(large).length<core.MOTION_RENDER_MAX_CHARS)
    assert.doesNotThrow(()=>core.readMotionScene(large))
  })
  console.log(`${checks} motion scene checks passed; ${work}`)
}
main().catch(e=>{console.error(e);process.exitCode=1})
