// Background actors of OpenMotion, run in the real engine (Chromium, Three.js) without any AI call: the kit's
// behaviours, the camera guard, the memory of looks between clips, the plan rules and the cost per frame.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/openmotion-actors-'))
const build = (entry, out) => require('esbuild').buildSync({ entryPoints: [entry], absWorkingDir: repo, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(work, out), external: ['electron', 'ffmpeg-static'], tsconfig: 'tsconfig.node.json', define: { __dirname: JSON.stringify(path.join(repo, 'out/main')) } })
build('src/main/services/openMotionRender.ts', 'render.cjs')
build('src/shared/openMotion.ts', 'shared.cjs')

// The rules that need no engine.
const shared = require(path.join(work, 'shared.cjs'))
const firstActor = { id: 'buyer', kind: 'ambient', role: 'buyer', look: '{"shirt":"blue"}' }
const ownActor = { id: 'unique', kind: 'anomaly', role: 'worker', look: '{"shirt":"red"}', anomaly: 'wave' }
const registry = shared.openMotionActorRegistry([[firstActor], [ownActor], [{ ...firstActor, look: '{"shirt":"black"}', anomaly: 'sleepy' }]], 1)
assert.deepEqual(registry.cast, [firstActor, ownActor], 'a replan forgot its own unique person or replaced the first look')
assert.deepEqual(registry.usedAnomalies, ['sleepy'], 'a replan counted its own gag as used in another clip')
assert.equal(shared.openMotionActorRegistry([[ownActor], []], 1).lastAnomaly, 'wave')
const auto = shared.openMotionExtrasOf(undefined)
assert.deepEqual(auto, { mode: 'auto', density: 'balanced', anomaly: 'auto', activity: 'subtle', request: '' })
assert.equal(shared.openMotionExtrasOf({ density: 'huge', anomaly: 'on' }).density, 'balanced')
const actor = (id, extra = {}) => ({ id, kind: 'ambient', role: 'pembeli', activity: 'walk', place: 'di jalan', relation: 'lewat', anomaly: '', ...extra })
const code = (...ids) => ids.map((id) => `scene.add(kit.extra("${id}",{}).group)`).join(';')
const plan = (actors, source, settings = auto, narration = 'Penjual es keliling kampung.', cast = [], last = '') => shared.openMotionExtrasPlanProblem({ use: actors.length > 0, reason: 'x', actors }, source, settings, narration, cast, last).problem
assert.equal(plan([actor('a'), actor('b')], code('a', 'b')), '')
assert.equal(plan([], ''), '')
assert.equal(shared.openMotionExtrasPlanProblem(undefined, 'return t=>{}', auto, 'x').problem, '', 'a source from before extras existed passes')
assert.match(plan([actor('a'), actor('b'), actor('c'), actor('d')], code('a', 'b', 'c', 'd')), /at most 3/)
assert.match(plan([actor('a')], ''), /never builds it/)
assert.match(plan([], code('a')), /does not list it/)
assert.match(plan([actor('a')], 'for(const n of names)kit.extra(n,{})'), /plain string/)
assert.match(plan([actor('a')], code('a', 'a')), /more than once/)
assert.match(plan([actor('a', { kind: 'anomaly', anomaly: 'umbrella' })], code('a'), { ...auto, anomaly: 'off' }), /switched off/)
assert.match(plan([actor('a', { kind: 'anomaly', anomaly: 'umbrella' })], code('a'), auto, 'Kapal itu tenggelam dan banyak korban.'), /serious/)
assert.match(plan([actor('a', { kind: 'anomaly', anomaly: 'umbrella' })], code('a'), { ...auto, anomaly: 'on' }, 'Rasulullah bersabda tentang sedekah.'), /serious/)
assert.match(plan([actor('a', { kind: 'anomaly', anomaly: 'umbrella' })], code('a'), auto, 'Penjual es keliling.', [], 'umbrella'), /already used/)
assert.equal(plan([actor('a', { kind: 'anomaly', anomaly: 'dance' })], code('a'), auto, 'Penjual es keliling.', [], 'umbrella'), '')
assert.match(plan([actor('a', { kind: 'anomaly' })], code('a')), /anomaly behaviours/)
assert.match(plan([actor('a')], code('a'), { ...auto, mode: 'manual' }), /asked for none/)
assert.equal(plan([actor('a')], code('a'), { ...auto, mode: 'manual', request: 'satu pembeli' }), '')
assert.match(plan([actor('pembeli_baru')], code('pembeli_baru'), auto, 'x', [{ id: 'pembeli_1', kind: 'ambient', role: 'Pembeli', look: '{}' }]), /use the id pembeli_1 again/)
assert.equal(plan([actor('pembeli_1')], code('pembeli_1'), auto, 'x', [{ id: 'pembeli_1', kind: 'ambient', role: 'pembeli', look: '{}' }]), '')
assert.equal(shared.openMotionSombre('Dulu es disimpan pakai serbuk gergaji.'), false)
assert.equal(shared.openMotionSombre('Ia wafat di usia muda.'), true)
const figures = (key, seconds) => Array.from({ length: 8 }, (_, i) => ({ t: i * 0.25, figures: { shown: 1, covered: [], sunk: [], bumped: [], strayed: [], ...(i * 0.25 < seconds ? { [key]: ['x'] } : {}) } }))
assert.equal(shared.openMotionFiguresProblem(figures('covered', 0.5), 0.25, 1, 3).problem, '', 'a short pass in front is not a fault')
assert.match(shared.openMotionFiguresProblem(figures('covered', 1.25), 0.25, 1, 3).problem, /stood between the lens/)
assert.match(shared.openMotionFiguresProblem(figures('sunk', 0.25), 0.25, 1, 3).problem, /below the ground/)
assert.match(shared.openMotionFiguresProblem(figures('bumped', 1), 0.25, 1, 3).problem, /through another person/)
assert.match(shared.openMotionFiguresProblem(figures('strayed', 0.5), 0.25, 1, 3).problem, /leaves the ground/)
assert.match(shared.openMotionFiguresProblem([], 0.25, 6, 5).message, /batas kepadatan/)
const hiding = shared.openMotionFiguresProblem(figures('none', 0), 0.25, 1, 3, ['x'])
assert(hiding.soft && /less than a second/.test(hiding.problem), 'someone never in the picture was not reported')
assert.equal(shared.openMotionFiguresProblem(figures('seen', 2), 0.25, 1, 3, ['x']).problem, '')
// What the narration says about the place and its people, and what follows from it.
const harbour = shared.openMotionExtraBrief('Kapal dari Amerika membawa balok es sampai ke pelabuhan Batavia. Warga berkerumun di dermaga.')
assert.equal(harbour.expects, 'likely'); assert(harbour.places.includes('harbour')); assert(harbour.candidates.some((c) => c.role === 'buruh pelabuhan'))
const engine = shared.openMotionExtraBrief('Getaran di dalam mesin diesel merambat lewat lapisan baja.')
assert.equal(engine.expects, 'possible'); assert.equal(engine.focus, true)
assert.equal(shared.openMotionExtraBrief('Dulu es dibungkus serbuk gergaji supaya awet.').expects, 'unlikely')
const wideBeat = [{ start: 0, end: 3, camera_motion: 'lateral_pan_reveal' }], closeBeat = [{ start: 0, end: 3, camera_motion: 'explainer_insert' }]
const empty = (beats, source = 'kit.person({})') => shared.openMotionExtrasPlanProblem({ use: false, reason: 'x', considered: harbour.candidates.map(c => ({ role: c.role, use: false, why: 'Already in the main cast' })), actors: [] }, source, auto, 'Warga berkerumun di pelabuhan.', [], '', { brief: harbour, beats })
assert(empty(wideBeat).soft && /speaks of other people/.test(empty(wideBeat).problem), 'an overlooked crowd was not asked about')
assert.equal(empty(closeBeat).problem, '', 'a clip of diagrams was pushed to add people')
assert.equal(empty(wideBeat, 'kit.person({});kit.person({});kit.person({})').problem, '', 'a cast of three was pushed to add people')
assert.match(shared.openMotionExtrasPlanProblem({ use: false, reason: 'x', considered: [], actors: [] }, '', auto, 'x', [], '', { brief: harbour, beats: closeBeat }).problem, /considered is empty/)
for (const considered of [[{ role: harbour.candidates[0].role, use: false, why: 'Not needed' }], harbour.candidates.map(c => ({ role: c.role, use: false, why: ' ' }))]) {
  assert.match(shared.openMotionExtrasPlanProblem({ use: false, reason: 'x', considered, actors: [] }, '', auto, 'x', [], '', { brief: harbour }).problem, /considered is incomplete/)
}
// Gags: suited to the place, the ones this video had go last, and a repeat inside one video is refused.
assert(!shared.openMotionExtraBrief('Awak kapal berjaga di anjungan.').anomalies.includes('umbrella'), 'an umbrella was offered on a ship')
const afterUmbrella = shared.openMotionExtraBrief('Penjual es keliling di jalan kampung.', ['umbrella'], ['dance'])
assert(!afterUmbrella.anomalies.includes('umbrella') && afterUmbrella.anomalies[0] !== 'dance', JSON.stringify(afterUmbrella.anomalies))
assert.match(shared.openMotionExtrasPlanProblem({ use: true, reason: 'x', considered: [], actors: [actor('a', { kind: 'anomaly', anomaly: 'umbrella' })] }, code('a'), auto, 'Penjual es keliling.', [], '', { usedAnomalies: ['umbrella'] }).problem, /already used the anomaly umbrella/)
// The guard's frame by frame hiding becomes whole beats of absence.
const guardSamples = [0, 0.25, 0.5, 2.0, 2.25, 4.1].map((t) => ({ t, figures: { shown: 0, covered: t === 0.25 || t === 2.25 ? ['x'] : [], sunk: [], bumped: [], strayed: [] } }))
assert.deepEqual(shared.openMotionExtraHides(guardSamples, [2, 4], 6), [{ id: 'x', from: 0, to: 4 }])
assert.deepEqual(shared.openMotionExtraHides(guardSamples.slice(0, 3), [2, 4], 6), [{ id: 'x', from: 0, to: 2 }])
assert.deepEqual(shared.openMotionExtraHides([{ t: 2.25, figures: { shown: 1, covered: [], withheld: ['tight_actor'], sunk: [], bumped: [], strayed: [] } }], [2, 4], 6), [{ id: 'tight_actor', from: 2, to: 4 }])
assert.match(shared.openMotionFiguresProblem(figures('clipped', 1), 0.25, 1, 3).problem, /inside a thing of the place/)
// A big head cut by the frame: reported in the opening after half a second, later only when it lasts; a face behind a post after a second.
const opened = shared.openMotionFiguresProblem(figures('cropped', 1), 0.25, 1, 3, [])
assert(opened.soft && /opening seconds/.test(opened.problem), 'a cut head in the opening was not reported')
const late = Array.from({ length: 12 }, (_, i) => ({ t: 2 + i * 0.25, figures: { shown: 1, covered: [], sunk: [], bumped: [], strayed: [], cropped: i < 3 ? ['x'] : [] } }))
assert.equal(shared.openMotionFiguresProblem(late, 0.25, 1, 3, []).problem, '', 'a head leaving the frame for a moment was reported')
assert.match(shared.openMotionFiguresProblem(figures('masked', 1), 0.25, 1, 3, []).problem, /behind a post/)
assert.deepEqual(shared.openMotionExtraHides([0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, figures: { shown: 1, covered: [], sunk: [], bumped: [], strayed: [], cropped: ['x'] } })), [2], 4), [{ id: 'x', from: 0, to: 2 }])
console.log('PASS plan rules, defaults, serious-narration switch and measured-fault messages')
console.log('PASS narration brief, candidate answers, crowd nudge, gag choice by place and history, beat absences')

// One street with a seller, the same for every case; `people` is the code that adds the background.
const scene = (people, shots = "kit.shot(camera,t,0,2,'lateral_pan_reveal',seller.head,{to:cart,distance:8});if(t>=2)kit.shot(camera,t,2,4,'medium_reaction_push',seller.head)") => ({
  title: 'Figuran', guide: 'uji', html: '', css: '',
  code: `const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,w/h,0.1,200),renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(1);renderer.setSize(w,h);root.appendChild(renderer.domElement);
kit.sky(scene,renderer,'day');scene.add(kit.ground({radius:20}));
const seller=kit.person({shirt:'#1f9e8f',hat:'peci'});scene.add(seller.group);
const cart=kit.cart({});cart.position.set(-2.4,0,0.2);scene.add(cart);
const house=kit.house({});house.position.set(5,0,-7);scene.add(house);const tree=kit.tree();tree.position.set(-6,0,-6);scene.add(tree);const fence=kit.fence(8);fence.position.set(0,0,-8);scene.add(fence);
${people}
return t=>{seller.face('smile',true);seller.pose({armR:[0.6+Math.sin(t*5)*0.2,0.8,0.6]});${shots};renderer.render(scene,camera)}`
})
const cases = {
  none: scene(''),
  street: scene(`const walker=kit.extra('pembeli_1',{kind:'ambient',role:'pembeli',look:{shirt:'#c9536b',hat:'hijab'},at:[-5,-4],to:[5,-4],activity:'walk'});scene.add(walker.group);
const sitter=kit.extra('bapak_duduk',{kind:'reactive',role:'warga',at:[3.2,-2.6],facing:-0.6,activity:'sit',react:[{at:1,how:'clap',to:seller.head,hold:1.5}]});scene.add(sitter.group);
const odd=kit.extra('payung',{kind:'anomaly',role:'warga',anomaly:'umbrella',at:[-4,-3],facing:0.5,activity:'idle'});scene.add(odd.group);`),
  // The same buyer in another clip, asked for with other clothes: the remembered look has to win.
  second: scene(`const walker=kit.extra('pembeli_1',{kind:'ambient',role:'pembeli',look:{shirt:'#000000',hat:'peci',build:'stout'},at:[4,-3],activity:'watch',watch:seller.head});scene.add(walker.group);`),
  blocker: scene(`const blocker=kit.extra('nyelonong',{kind:'ambient',role:'warga',at:[0.3,2.2],facing:0,activity:'idle'});scene.add(blocker.group);`, "kit.shot(camera,t,0,4,'medium_reaction_push',seller.head,{side:0})"),
  bumped: scene(`const twin=kit.extra('nempel',{kind:'ambient',role:'warga',at:[0.2,0.1],activity:'idle'});scene.add(twin.group);`),
  sunk: scene(`const low=kit.extra('amblas',{kind:'ambient',role:'warga',at:[3,-3],y:-0.6,activity:'idle'});scene.add(low.group);`),
  inCart: scene(`const stuck=kit.extra('nembus',{kind:'ambient',role:'warga',at:[-2.4,0.2],activity:'idle'});scene.add(stuck.group);const passer=kit.extra('lewat',{kind:'ambient',role:'warga',at:[-6,0.2],to:[2,0.2],activity:'walk',pace:'cepat'});scene.add(passer.group);`),
  // One head large at the frame's edge in a close shot, and a reacting person whose face is behind the cart's roof post.
  edge: scene(`const near=kit.extra('kepotong',{kind:'ambient',role:'warga',at:[0.5,-1.2],to:[2.4,-1.2],activity:'walk',pace:'santai',once:true});scene.add(near.group);`, "kit.shot(camera,t,0,4,'lateral_pan_reveal',seller.head,{to:seller.head,distance:5,side:0})"),
  strayed: scene(`const far=kit.extra('nyasar',{kind:'ambient',role:'warga',at:[18,-3],to:[26,-3],activity:'walk',pace:'cepat'});scene.add(far.group);`),
  crowd: scene(Array.from({ length: 6 }, (_, i) => `scene.add(kit.extra('warga_${i}',{kind:'ambient',role:'warga ${i}',at:[${-5 + i * 2},${-3 - (i % 2)}],activity:'idle'}).group);`).join('')),
  // Every activity, reaction and gag once, to see that none throws and each is the same at the same time.
  all: scene(`const a=kit.extra('idle',{at:[-6,-3]}),b=kit.extra('walk',{at:[-6,-5],to:[6,-5],activity:'walk',pace:'cepat'}),c=kit.extra('sit',{at:[5,-3],activity:'sit',watch:seller.head}),d=kit.extra('watch',{at:[4,-4.5],activity:'watch',watch:[0,1,0]}),e=kit.extra('carry',{at:[-5,-6.5],to:[5,-6.5],activity:'carry'}),f=kit.extra('chat_a',{at:[-4,-2],activity:'chat'}),g=kit.extra('chat_b',{at:[-3,-2.6],activity:'chat',with:f});
for(const [i,task] of ['sweep','wipe','hammer','stir','lift'].entries())scene.add(kit.extra('work_'+task,{at:[-7+i*1.5,-7.5],activity:'work',task}).group);
for(const [i,how] of ['turn','shock','laugh','clap','cheer','point','nod'].entries())scene.add(kit.extra('react_'+how,{kind:'reactive',at:[-7+i*1.2,-9],react:[{at:0.5+i*0.3,how,to:seller.head}]}).group);
for(const [i,anomaly] of ['umbrella','silly_walk','overreact','peek','dance','backwards','sleepy','wave','stack','stretch'].entries())scene.add(kit.extra('odd_'+anomaly,{kind:'anomaly',anomaly,at:[-7+i*2,-11],to:[-5+i*2,-11]}).group);
const helper=kit.extra('pembantu',{kind:'supporting',activity:'manual'});helper.group.position.set(1.4,0,0.4);helper.group.rotation.y=-1.2;
for(const one of [a,b,c,d,e,f,g,helper])scene.add(one.group);`, "kit.shot(camera,t,0,4,'crane_pull_back',[0,1,-5],{distance:11})")
}
fs.writeFileSync(path.join(work, 'cases.json'), JSON.stringify(cases))
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(path.join(work, 'userdata'))});
app.on('window-all-closed',()=>{});
const work=${JSON.stringify(work)},cases=JSON.parse(fs.readFileSync(path.join(work,'cases.json'),'utf8')),W=540,H=960;
app.whenReady().then(async()=>{
const {probeOpenMotion}=require('./render.cjs');const shared=require('./shared.cjs');
const win=new BrowserWindow({show:false,width:W,height:H,useContentSize:true,frame:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
win.setContentSize(W,H);
await win.loadFile(${JSON.stringify(path.join(repo, 'out/renderer/openmotion.html'))});
const run=(js)=>win.webContents.executeJavaScript(js);
const load=(source,stage)=>run('window.__openMotion.load('+JSON.stringify(source)+','+W+','+H+',4,[],'+JSON.stringify(stage||{})+')');
const take=async(t)=>{await run('window.__openMotion.frame('+t+')');return (await win.webContents.capturePage({x:0,y:0,width:W,height:H},{stayHidden:true,stayAwake:true})).toPNG()};
const read=()=>run('window.__openMotion.read(0.25)');
const ids=(samples,key)=>[...new Set(samples.flatMap(s=>s.figures?s.figures[key]:[]))];

await load(cases.street,{limit:3});
const first=await take(1.3);await take(3.1);await take(0.2);const again=await take(1.3);
assert(first.equals(again),'the same time gave another picture after seeking away and back');
assert(!first.equals(await take(2.9)),'background people did not move');
fs.writeFileSync(path.join(work,'with.png'),await take(1.6));
const census=await run('window.__openMotion.extras()');
assert.deepEqual(census.map(e=>e.id),['pembeli_1','bapak_duduk','payung']);
assert.equal(census[2].anomaly,'umbrella');
const buyer=JSON.parse(census[0].look);assert.equal(buyer.shirt,'#c9536b');assert.equal(buyer.hat,'hijab');
const street=await read();
assert.deepEqual(['covered','sunk','bumped','strayed'].flatMap(k=>ids(street.samples,k)),[],'a well placed background was flagged');
const wide=street.samples.filter(s=>s.t<2),tight=street.samples.filter(s=>s.t>=2.25);
assert(wide.every(s=>s.figures.shown===3),'the wide shot lost a background person');
assert(tight.every(s=>s.figures.shown<=1),'a close shot kept more than one background person');
console.log('PASS deterministic behaviours, census, clean placement, close shot thins the background');

// A background person does not move the lens, and switched off the picture is the scene without them.
await load(cases.street,{limit:3,off:true});
const hiddenLens=(await read()).samples.map(s=>s.lens);
assert.deepEqual(hiddenLens.map(l=>l.map(v=>+v.toFixed(4))),street.samples.map(s=>s.lens.map(v=>+v.toFixed(4))),'the lens stood elsewhere because of background people');
const off=await take(1.6);
await load(cases.none,{});
const bare=await take(1.6);fs.writeFileSync(path.join(work,'without.png'),bare);
assert(off.equals(bare),'hidden background people still changed the picture');
console.log('PASS background people leave the camera alone; hidden, the frame equals the scene without them');

// The same id in another clip keeps its first look, whatever that clip's code passes.
await load(cases.second,{cast:[{id:'pembeli_1',look:census[0].look}]});
assert.equal((await run('window.__openMotion.extras()'))[0].look,census[0].look,'a remembered person changed clothes');
await load(cases.second,{});
assert.notEqual((await run('window.__openMotion.extras()'))[0].look,census[0].look);
console.log('PASS identity kept between clips through the remembered look');

// Someone standing in front of the face that is filmed is not drawn, and the fault is measured.
await load(cases.blocker,{});
const blocked=await read();
// Near the end the lens has pushed in past them and they are out of the picture, which is no longer a fault.
assert(blocked.samples.filter(s=>s.t<=3).every(s=>s.figures.covered.includes('nyelonong')&&s.figures.shown===0),'a person in front of the main face was drawn');
const guarded=await take(2);
await load(cases.none.code?{...cases.none,code:cases.none.code.replace("kit.shot(camera,t,0,2,'lateral_pan_reveal',seller.head,{to:cart,distance:8});if(t>=2)kit.shot(camera,t,2,4,'medium_reaction_push',seller.head)","kit.shot(camera,t,0,4,'medium_reaction_push',seller.head,{side:0})")}:cases.none,{});
assert(guarded.equals(await take(2)),'the hidden person left a trace in the picture');
for(const [name,key] of [['bumped','bumped'],['sunk','sunk'],['strayed','strayed']]){
 await load(cases[name],{});const found=ids((await read()).samples,key);assert(found.length===1,name+' was not measured: '+JSON.stringify(found));
}
// Standing in the cart, and walking through it: both are measured; the clean street has nobody inside anything.
await load(cases.inCart,{});const through=ids((await read()).samples,'clipped');
assert(through.includes('nembus')&&through.includes('lewat'),'a person inside the cart was not measured: '+JSON.stringify(through));
await load({...cases.inCart,code:cases.inCart.code.replace("activity:'idle'","activity:'manual'").replace('scene.add(stuck.group);','stuck.group.position.set(-2.4,0,0.2);scene.add(stuck.group);')},{});
assert(ids((await read()).samples,'clipped').includes('nembus'),'manual animation bypassed prop collision checks');
assert.deepEqual(ids(street.samples,'clipped'),[],'someone on open ground was measured as inside a thing');
await load(cases.edge,{});const edge=await read();
assert(ids(edge.samples,'cropped').includes('kepotong'),'a large head cut by the frame edge was not measured');
assert(!/cut in half/.test(shared.openMotionFiguresProblem(street.samples,0.25,3,3,[]).problem),'someone walking through the frame edge was reported as a cut head');assert.deepEqual(shared.openMotionExtraHides(street.samples,[2],4).filter(h=>h.id==='pembeli_1'&&h.from===0),[],'a passer-by was made to sit a beat out');
// Told to sit a beat out, the person is absent for all of it and nothing is reported as covered.
await load(cases.blocker,{hides:[{id:'nyelonong',from:0,to:4}]});
const absent=await read();
assert(absent.samples.every(s=>s.figures.shown===0&&!s.figures.covered.length),'a scheduled absence was not kept');
assert(guarded.equals(await take(2)),'a scheduled absence changed the picture');
await load(cases.crowd,{limit:3});
const crowd=await read();
assert.equal((await run('window.__openMotion.extras()')).length,6);
assert(crowd.samples.every(s=>s.figures.shown<=3),'more background people were drawn than the limit');
console.log('PASS cover guard, beat absence, people and prop collision, floor, area and density limit');

await load(cases.all,{limit:8});
const zoo=await read();assert(zoo.samples.length>=15);
const one=await take(2.2);await take(0.4);const two=await take(2.2);
assert(one.equals(two),'a behaviour is not a function of time');
fs.writeFileSync(path.join(work,'all.png'),await take(2.6));
console.log('PASS every activity, reaction and anomaly runs and repeats ('+(await run('window.__openMotion.extras()')).length+' people)');

// What five background people cost per frame, drawn at this window's size.
// Drawn without waiting for the browser to paint: a hidden window paints about once a second, which would hide the difference.
const cost=async(source,stage)=>{await load(source,stage);await take(0);await run('window.__openMotion.read(0.5)');const started=Date.now();await run('window.__openMotion.read(0.05)');return (Date.now()-started)/80};
const base=await cost(cases.none,{}),three=await cost(cases.street,{limit:3}),six=await cost(cases.crowd,{limit:5});
console.log('COST ms per frame at '+W+'x'+H+': none '+base.toFixed(1)+', three '+three.toFixed(1)+', five '+six.toFixed(1));
assert(six<base*3+15,'five background people more than tripled the frame time');
win.destroy();

// The app's own test run: a good scene passes with its people listed, a blocked face is sent back.
const good=await probeOpenMotion(cases.street,4,1080,1920,new AbortController().signal,[],[2],'',{limit:3});
// This street films its seller close, so two of the three are outside every frame: reported, but only as polish.
assert(good.soft&&/bapak_duduk, payung are in the picture for less than a second/.test(good.problem),good.problem);assert.equal(good.extras.length,3);assert.equal(good.frames.length,2);
const bad=await probeOpenMotion(cases.blocker,4,1080,1920,new AbortController().signal,[],[],'',{limit:3});
assert.match(bad.problem,/nyelonong stood between the lens/);
const many=await probeOpenMotion(cases.crowd,4,1080,1920,new AbortController().signal,[],[2],'',{limit:3});
assert.match(many.problem,/builds 6 background people/);
console.log('PASS test run reports people nobody sees as polish, and sends back a covered face and a crowd over the limit');
app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
`)
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
const log = fs.openSync(path.join(work, 'electron.log'), 'w'), child = spawn(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, stdio: ['ignore', log, log] }); fs.closeSync(log)
const timer = setTimeout(() => child.kill('SIGKILL'), 8 * 60 * 1000)
console.log(work)
child.on('close', (status) => {
  clearTimeout(timer)
  console.log(fs.readFileSync(path.join(work, 'electron.log'), 'utf8').slice(-4000))
  if (status !== 0) { console.error('FAIL OpenMotion background actors'); process.exitCode = 1 }
  else console.log('PASS OpenMotion background actors; pictures in ' + work)
})
