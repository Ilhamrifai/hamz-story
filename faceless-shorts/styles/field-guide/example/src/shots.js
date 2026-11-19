// HOW FISH KNOW YOU'RE THERE: the shot list (Field Guide 3D example).
// One pond, built once; every shot films it from somewhere else. A shot: { id, at, note, draw(lt, d, t, blit) }:
// pose the world for film time t, move the camera, E.render(...), blit(), then the 2D overlay (chips, labels, cards).
// Times come from the voice: cut(i) = just before line i, Wd('word', i) = when that word is said.
import * as THREE from 'three';
import { ctx, clamp, lerp, seg, eo, eio, ess } from './core/lib.js';
import { L, Wd, T } from './core/timing.js';
import { camera, medium, MEDIUM } from './core/engine.js';
import { pond, waterline, groundY } from './core/pond.js';
import { bobber, quill, rig, Line } from './core/tackle.js';
import { Fish } from './core/fish.js';
import { angler } from './core/angler.js';
import { chip, arrowLabel, label, tag, meter, titleCard, quoteCard, pill, recap, blitBlur, life, ICONS, COL } from './core/hud.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, k) => a.clone().lerp(b, k);

export function buildShots(E, GL) {
  const S = [], CUES = [], add = (o) => (S.push(o), o), cue = (t, type, o = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cut = (i) => (i === 0 ? 0 : L(i) - 0.08);
  const cam = camera(50);
  const project = (p) => { const v = p.clone().project(cam); return [(v.x + 1) / 2 * 1080, (1 - v.y) / 2 * 1920]; };

  // ── the world ──────────────────────────────────────────────────────────
  const ANG0 = [-4.5, -12.85];                                            // the angler's spot (kept clear of tall grass)
  const P = pond(E, { clearings: [[ANG0[0], ANG0[1], 1.8]] }), scene = P.scene;
  const BOB = V3(0.3, 0, -6.2);                                           // where the float sits
  const R = rig(scene, { float: bobber(), depth: 0.8 });
  const Q = rig(scene, { float: quill(), depth: 1.0 }); [Q.float, Q.line.mesh, Q.hook, ...Q.weights].forEach((o) => (o.visible = false));
  const fish = new Fish({ len: 0.34, look: 'sunfish', seed: 2 }); scene.add(fish.group);
  const pals = [0, 1, 2].map((i) => { const f = new Fish({ len: 0.2 + i * 0.03, look: i === 1 ? 'perch' : 'sunfish', seed: 5 + i }); scene.add(f.group); return f; });
  const man = angler(); scene.add(man.group);
  const ANG = V3(ANG0[0], groundY(ANG0[0], ANG0[1]), ANG0[1]), YAW = Math.atan2(BOB.x - ANG.x, BOB.z - ANG.z);   // on the far-left bank, off-frame in the float shots
  const TOW = V3(Math.sin(YAW), 0, Math.cos(YAW)), SHORE = ANG.clone().addScaledVector(TOW, 1.1).setY(0);
  man.at(ANG.x, ANG.y, ANG.z, YAW);
  const mainLine = new Line(0.0022); scene.add(mainLine.mesh);
  const bird = (() => {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#2B2B2E', roughness: 0.9, side: THREE.DoubleSide });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.4, 4, 8).rotateZ(Math.PI / 2), m); g.add(body);
    const wing = (s) => { const w = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.12, s * 0.75), new THREE.Vector2(-0.18, s * 0.7), new THREE.Vector2(-0.16, 0)])).rotateX(Math.PI / 2), m); g.add(w); return w; };
    g.userData.wings = [wing(1), wing(-1)]; g.scale.setScalar(2.4); g.traverse((o) => (o.castShadow = true)); scene.add(g); g.visible = false; return g;
  })();
  medium(scene);

  // lighting the line from the rod tip to the float, sagging onto the water
  const castLine = (floatAt, on = true) => {
    mainLine.mesh.visible = on; if (!on) return;
    const tip = man.rodTip(), top = R.float.localToWorld(R.float.userData.top.clone());
    const a = tip, b = top, mid = mix(a, b, 0.75); mid.y = 0.02;
    mainLine.set([a, mix(a, mid, 0.5).setY(lerp(a.y, 0.02, 0.6)), mid, mix(mid, b, 0.6).setY(0.015), b], 60);
  };

  // the "idle" pond at film time t: fish hovering by the bait, float bobbing, man holding still
  const idle = (t, o = {}) => {
    const bob = Math.sin(t * 1.7) * 0.006 + (o.dip || 0);
    R.update({ at: V3(BOB.x, -bob * 0 + bob, BOB.z), tilt: Math.sin(t * 1.3) * 0.04, t, wiggle: 0.3 });
    const fx = o.fx ?? BOB.x - 0.42, fy = o.fy ?? -0.78, fz = o.fz ?? BOB.z + 0.12;
    fish.at(fx + Math.sin(t * 0.6) * 0.02, fy + Math.sin(t * 0.9) * 0.015, fz, o.yaw ?? 0, o.pitch ?? 0.05).swim(t, { speed: o.speed ?? 0.35, amp: o.amp ?? 0.35, turn: o.turn ?? 0, nibble: o.nibble ?? 0 });
    pals.forEach((f, i) => { const a = t * 0.15 + i * 2.1; f.at(BOB.x - 1.6 + Math.cos(a) * (1.2 + i * 0.3), -1.7 - i * 0.25, BOB.z - 1.8 + Math.sin(a) * 0.8, -a - Math.PI / 2, 0).swim(t + i, { speed: 0.6, amp: 0.5 }); });
    man.at(ANG.x, ANG.y, ANG.z, YAW).pose({ t, crouch: o.crouch ?? 0, lift: o.lift ?? 0, reel: o.reel ?? 0, walk: o.walk ?? 0, stomp: o.stomp ?? 0 });
    castLine(BOB, o.line ?? true);
    bird.visible = false;
  };
  const shoot = (from, to, at, at2, k, look = {}) => {
    const fov = look.fov || 50; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.position.copy(mix(from, to, k)); if (look.split) cam.position.y = 0;
    const tgt = at2 ? mix(at, at2, k) : at; cam.lookAt(tgt);
    if (look.roll) cam.rotateZ(look.roll);
    cam.updateMatrixWorld(); look.before?.();
    E.render(scene, cam, { focus: look.focus ?? cam.position.distanceTo(tgt), aperture: look.aperture ?? 0.0016, maxblur: look.maxblur ?? 0.01, bloom: 0.22, ...look });
  };
  const SPLIT = { split: true, aperture: 0.0012, maxblur: 0.009 };
  const UNDER = { aperture: 0.002, maxblur: 0.012 };

  // ── 1 · the float on the mirror, then down to the waterline ──────────────
  add({ id: 'open', at: 0, note: 'float on the mirror → dip to the waterline', draw(lt, d, t, blit) {
    P.water.clearRings(); P.water.ring(BOB.x, BOB.z, 0.2, 0.6); P.water.ring(BOB.x, BOB.z, Wd('knows', 0), 0.5);
    const turn = eio(seg(t, Wd('knows', 0), Wd('knows', 0) + 0.6));
    idle(t, { yaw: lerp(0, 0.5, turn), nibble: 0.3 * Math.max(0, Math.sin(t * 5)) * (1 - turn) });
    const dive = eio(seg(t, L(1) + 0.3, cut(2)));
    const a = V3(BOB.x + 0.38, 0.2, BOB.z + 0.92), b = V3(BOB.x + 0.28, 0.13, BOB.z + 0.72), c = V3(BOB.x - 0.1, 0, BOB.z + 3.0);
    const from = mix(a, b, seg(t, 0, L(1) + 0.3)), lookA = V3(BOB.x, 0.01, BOB.z), lookB = V3(BOB.x, -0.72, BOB.z);
    const pos = mix(from, c, dive); if (dive > 0.97) pos.y = 0;
    shoot(pos, pos, mix(lookA, lookB, dive), null, 0, { fov: lerp(34, 50, dive), focus: lerp(0.95, 3.1, dive), aperture: lerp(0.004, 0.0012, dive), maxblur: 0.012, t });
    blit(); waterline(ctx, cam);
  } });
  cue(0.25, 'plop', { gain: 0.5 }); cue(Wd('knows', 0), 'ripple', { gain: 0.6 }); cue(L(1) + 0.4, 'whoosh', { gain: 0.6 });

  // ── 2 · split view: title, three alarms ─────────────────────────────────
  add({ id: 'title', at: cut(2), note: 'split view, title card, 3 ALARMS', draw(lt, d, t, blit) {
    idle(t, { yaw: 0.5 - 0.5 * eio(seg(t, cut(2), cut(2) + 1.5)) });
    const k = eio(lt / d);
    shoot(V3(BOB.x - 0.1, 0, BOB.z + 3.0), V3(BOB.x - 0.05, 0, BOB.z + 2.5), V3(BOB.x, -0.72, BOB.z), V3(BOB.x, -0.75, BOB.z), k, { ...SPLIT, t });
    blit(); waterline(ctx, cam);
    titleCard({ kicker: 'THE POND SERIES', l1: 'Why Fish Always', l2: 'Know You\'re There', k: life(t, Wd('Down', 2) - 0.1, Wd('most', 3) + 0.2, 0.5, 0.4), y: 300 });
    chip('3 ALARMS', { tone: 'salmon', icon: ICONS.rings, t, k: life(t, Wd('three', 3) - 0.05, T.lines[3].end + 0.4) });
  } });
  cue(Wd('Down', 2), 'chime', { gain: 0.5 }); cue(Wd('three', 3), 'chime');

  // ── 3 · alarm one: the eye ──────────────────────────────────────────────
  add({ id: 'eye', at: cut(4), note: 'under water, close on the eye: EYES', draw(lt, d, t, blit) {
    idle(t, { yaw: 0.15, pitch: 0.12 });
    const e = fish.group.localToWorld(V3(0.12, 0.03, 0.03));
    const k = eio(lt / d);
    shoot(mix(e, e.clone().add(V3(0.32, -0.04, 0.55)), 1), e.clone().add(V3(0.2, -0.02, 0.38)), e, null, k, { ...UNDER, fov: 40, focus: 0.45, aperture: 0.006, maxblur: 0.014, t });
    blit();
    chip('EYES', { tone: 'blue', icon: ICONS.window, t, k: life(t, Wd('eyes', 4) - 0.1, cut(5) + 0.1) });
  } });
  cue(cut(4), 'whoosh', { gain: 0.5 }); cue(Wd('eyes', 4), 'chime');

  // ── 4 · Snell's window: the sky squeezed into a circle, a mirror all round ──
  // The camera sits just under the fish looking up, so the window it sees is (nearly) the fish's: the dashed rim is
  // the real 48.6° boundary for the camera's own position, i.e. exactly where the picture changes from sky to mirror.
  add({ id: 'window', at: cut(5), note: "under the fish looking up: Snell's window, 97°, MIRROR", draw(lt, d, t, blit) {
    idle(t, { yaw: 0.3, pitch: 0.3, fx: BOB.x - 0.25, fy: -0.95, fz: BOB.z + 0.1 });
    const k = eio(lt / d);
    shoot(V3(BOB.x - 0.35, -1.8, BOB.z + 1.15), V3(BOB.x - 0.3, -1.92, BOB.z + 1.0), V3(BOB.x - 0.2, 0, BOB.z - 0.55), V3(BOB.x - 0.25, 0, BOB.z - 0.65), k, { ...UNDER, fov: 74, focus: 1.3, aperture: 0.0008, t, before: () => P.water.snell(cam.position) });
    blit();
    const kc = life(t, Wd('circle', 5) - 0.2, cut(8), 0.5, 0.3);
    if (kc > 0) {
      const r = -cam.position.y * Math.tan(48.6 * Math.PI / 180), pts = [];
      const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
      for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2, p = V3(cam.position.x + Math.cos(a) * r, 0, cam.position.z + Math.sin(a) * r); if (p.clone().sub(cam.position).dot(fwd) > 0.2) pts.push(project(p)); else pts.push(null); }
      const draw = seg(t, Wd('circle', 5) - 0.2, Wd('circle', 5) + 0.6);
      ctx.save(); ctx.globalAlpha = kc; ctx.strokeStyle = COL.amber; ctx.lineWidth = 5; ctx.shadowColor = 'rgba(247,180,80,0.8)'; ctx.shadowBlur = 16; ctx.setLineDash([18, 12]);
      ctx.beginPath(); let pen = false; const n = Math.round(pts.length * draw);
      for (let i = 0; i < n; i++) { const p = pts[i]; if (!p) { pen = false; continue; } if (!pen) { ctx.moveTo(p[0], p[1]); pen = true; } else ctx.lineTo(p[0], p[1]); }
      ctx.stroke(); ctx.restore();
    }
    label(540, 470, '97° of sky', { k: life(t, Wd('ninety', 6) - 0.1, Wd('mirror', 7) - 0.1, 0.3, 0.3), tone: 'amber', size: 64 });
    chip('MIRROR', { tone: 'white', icon: ICONS.mirror, t, k: life(t, Wd('mirror', 7) - 0.1, cut(8) + 0.1) });
  } });
  cue(cut(5), 'whoosh', { gain: 0.5 }); cue(Wd('circle', 5), 'shimmer'); cue(Wd('mirror', 7), 'chime');

  // ── 5 · the edge of the window: you, squeezed in at the rim ─────────────
  add({ id: 'edge', at: cut(8), note: 'looking toward the bank through the rim: SPOTTED', draw(lt, d, t, blit) {
    idle(t, { yaw: 0.2, fx: BOB.x - 1.2, fy: -0.9, fz: BOB.z - 1.0 });
    const k = eio(lt / d);
    shoot(BOB.clone().addScaledVector(TOW, 1.0).add(V3(TOW.z, 0, -TOW.x).multiplyScalar(-0.9)).setY(-1.5), BOB.clone().addScaledVector(TOW, 0.7).add(V3(TOW.z, 0, -TOW.x).multiplyScalar(-0.8)).setY(-1.4), BOB.clone().addScaledVector(TOW, -4.5).setY(2.6), BOB.clone().addScaledVector(TOW, -4.6).setY(2.7), k, { ...UNDER, fov: 50, focus: 1.2, aperture: 0.0015, t, before: () => P.water.snell(cam.position) });
    blit();
    { // where the angler's head appears: the refracted ray (Snell) toward him meets the surface here
      const head = ANG.clone().add(V3(0, 1.7, 0)), c = cam.position, hd = head.clone().sub(c).setY(0), dist = hd.length(); hd.normalize();
      const elev = Math.atan2(head.y, dist), th = Math.asin(Math.cos(elev) / 1.333), at = c.clone().addScaledVector(hd, -c.y * Math.tan(th)).setY(0);
      tag(560, 900, 'you, squeezed into the rim', { k: life(t, Wd('see', 9) + 0.1, Wd('standing', 9)), to: project(at) });
    }
    chip('SPOTTED', { tone: 'salmon', icon: ICONS.window, t, k: life(t, Wd('see', 9) - 0.1, Wd('standing', 9) + 0.1) });
  } });
  cue(cut(8), 'whoosh', { gain: 0.5 }); cue(Wd('see', 9), 'chime');

  // ── 6 · the angler, standing tall on the bank (seen from the water) ──────
  add({ id: 'bank', at: Wd('standing', 9) - 0.08, note: 'low from the water: the angler stands tall', draw(lt, d, t, blit) {
    idle(t);
    const k = eio(lt / d), head = ANG.clone().add(V3(0, 1.4, 0));
    shoot(ANG.clone().addScaledVector(TOW, 5.2).add(V3(0.8, 0, 0)).setY(0.12), ANG.clone().addScaledVector(TOW, 4.4).add(V3(0.7, 0, 0)).setY(0.18), head, head.clone().add(V3(0, 0.15, 0)), k, { fov: 42, focus: 4.8, aperture: 0.0016, t });
    blit();
    tag(700, 760, 'what the fish sees', { k: life(t, Wd('standing', 9) + 0.2, cut(10)), to: project(head.clone().add(V3(0.15, 0.1, 0))) });
  } });
  cue(Wd('standing', 9) - 0.08, 'whoosh', { gain: 0.45 });

  // ── 7 · alarm two: the body (lateral line) ──────────────────────────────
  add({ id: 'body', at: cut(10), note: 'side-on under water: BODY, the lateral line lights up', draw(lt, d, t, blit) {
    idle(t, { yaw: 0, pitch: 0.02, fx: BOB.x - 0.45, fy: -0.8 });
    const glow = seg(t, Wd('sensors', 11) - 0.1, Wd('sensors', 11) + 0.5); fish.glowLine(glow, t);
    const c = fish.group.position.clone(), k = eio(lt / d);
    shoot(c.clone().add(V3(-0.05, 0.05, 1.05)), c.clone().add(V3(0.05, 0.03, 0.85)), c, null, k, { ...UNDER, fov: 40, focus: 0.95, aperture: 0.004, t });
    blit();
    chip('BODY', { tone: 'amber', icon: ICONS.lateral, t, k: life(t, Wd('body', 10) - 0.1, cut(12) + 0.05) });
    const flank = project(fish.group.localToWorld(V3(0.0, 0.03, 0.04)));
    tag(flank[0] + 150, flank[1] + 230, 'lateral line', { k: life(t, Wd('lateral', 11) - 0.1, cut(12)), to: flank });
  } });
  cue(cut(10), 'whoosh', { gain: 0.5 }); cue(Wd('body', 10), 'chime'); cue(Wd('sensors', 11), 'shimmer');

  // ── 8 · thump: boots on the bank ────────────────────────────────────────
  const steps = () => [Wd('feels', 12), Wd('thump', 12), Wd('boots', 12), Wd('mud', 12)];
  add({ id: 'thump', at: cut(12), note: 'low at the boots: every step thumps, meter jumps', draw(lt, d, t, blit) {
    const st = steps(); let stomp = 0, last = -9;
    st.forEach((s) => { if (t >= s - 0.3 && t < s + 0.15) stomp = seg(t, s - 0.3, s + 0.15); if (t >= s) last = s; });
    P.water.clearRings(); st.forEach((s, i) => P.water.ring(SHORE.x + i * 0.15, SHORE.z + 0.3, s + 0.05, 0.9));
    idle(t, { stomp, line: false });
    const wp = ANG.clone().addScaledVector(TOW, lerp(-0.9, 0, seg(t, cut(12), Wd('mud', 12))));
    man.at(wp.x, groundY(wp.x, wp.z), wp.z, YAW).pose({ t, walk: 0.5, stomp });
    const boot = V3(wp.x, groundY(wp.x, wp.z) + 0.25, wp.z);
    const k = eio(lt / d);
    shoot(boot.clone().addScaledVector(TOW, 2.6).add(V3(0.9, 0.12, 0)), boot.clone().addScaledVector(TOW, 2.2).add(V3(0.75, 0.15, 0)), boot.clone().add(V3(0, 0.35, 0)), null, k, { fov: 42, focus: 2.4, aperture: 0.0025, t });
    blit();
    const hits = st.filter((s) => t >= s).length, pulse = Math.exp(-(t - last) * 4);
    meter({ label: 'Fish feels', value: ['quiet', 'thump', 'THUMP', 'THUMP!', 'THUMP!!'][hits], frac: hits / 4 * (0.85 + 0.15 * pulse), tone: hits > 2 ? 'salmon' : 'amber', k: life(t, Wd('feels', 12) - 0.2, cut(13) + 0.05) });
  } });
  cue(cut(12), 'whoosh', { gain: 0.4 }); steps().forEach((s) => cue(s, 'thump'));

  // ── 9 · sound: four times faster in water ───────────────────────────────
  add({ id: 'sound', at: cut(13), note: 'split view near the bank: slow rings in air, fast rings in water', draw(lt, d, t, blit) {
    idle(t);
    const k = eio(lt / d);
    shoot(BOB.clone().addScaledVector(TOW, 2.0).setY(0), BOB.clone().addScaledVector(TOW, 1.5).setY(0), SHORE.clone().setY(-0.9), null, k, { ...SPLIT, t });
    blit(); waterline(ctx, cam);
    const src = project(SHORE), hy = src[1];
    ctx.save(); ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      const air = ((t * 0.35 + i / 5) % 1), wat = ((t * 1.4 + i / 5) % 1);
      ctx.strokeStyle = `rgba(255,236,200,${0.55 * (1 - air)})`; ctx.beginPath(); ctx.arc(src[0], hy, 30 + air * 520, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = `rgba(247,191,95,${0.8 * (1 - wat)})`; ctx.shadowColor = 'rgba(247,180,80,0.6)'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(src[0], hy, 30 + wat * 1100, 0, Math.PI); ctx.stroke(); ctx.shadowBlur = 0;
    }
    ctx.restore();
    const kk = life(t, Wd('four', 13) - 0.2, cut(14) + 0.05);
    meter({ label: 'Sound in air', value: '343 m/s', frac: 343 / 1480, tone: 'blue', k: kk, y: 200 });
    meter({ label: 'Sound in water', value: '1,480 m/s', frac: 1, tone: 'amber', k: life(t, Wd('water', 13) - 0.1, cut(14) + 0.05), y: 390 });
  } });
  cue(cut(13), 'whoosh', { gain: 0.4 }); cue(Wd('four', 13), 'chime'); cue(Wd('water', 13), 'chime', { gain: 0.8 });

  // ── 10 · alarm three: a shadow from above, and the fish runs ────────────
  add({ id: 'shadow', at: cut(14), note: 'split view: SHADOWS, a bird crosses, the fish bolts: RUN!', draw(lt, d, t, blit) {
    const run = seg(t, Wd('run', 16) - 0.1, Wd('run', 16) + 0.7);
    idle(t, run > 0 ? { fx: BOB.x - 0.42 - eio(run) * 2.6, fz: BOB.z + 0.12 + eio(run) * 0.6, yaw: Math.PI - 0.3, speed: 2.4, amp: 1.2 } : { speed: 0.4 });
    const b0 = Wd('shadow', 15) - 0.4, b1 = Wd('bird', 15) + 0.6, kb = seg(t, b0, b1);
    // fly the bird so that its SHADOW crosses the lake floor right in front of the lens
    bird.visible = kb > 0 && kb < 1;
    if (bird.visible) { const sh = V3(lerp(3.5, -3.5, kb), -1.6, lerp(BOB.z - 3.5, BOB.z + 1.5, kb)), up = (4.5 + 1.6) / P.sunDir.y; bird.position.copy(sh).addScaledVector(P.sunDir, up); bird.rotation.set(0, Math.atan2(-5, -7), 0); const f = Math.sin(t * 9) * 0.55; bird.userData.wings[0].rotation.x = f; bird.userData.wings[1].rotation.x = -f; }
    const k = eio(lt / d);
    shoot(V3(BOB.x - 0.2, 0, BOB.z + 3.1), V3(BOB.x - 0.3, 0, BOB.z + 2.7), V3(BOB.x - 0.3, -0.7, BOB.z), null, k, { ...SPLIT, t });
    blit(); waterline(ctx, cam);
    chip('SHADOWS', { tone: 'blue', icon: ICONS.shadow, t, k: life(t, Wd('shadows', 14) - 0.1, Wd('bird', 15) + 0.2) });
    chip('RUN!', { tone: 'amber', icon: ICONS.under, t, k: life(t, Wd('run', 16) - 0.05, cut(17) + 0.05) });
  } });
  cue(cut(14), 'whoosh', { gain: 0.4 }); cue(Wd('shadows', 14), 'chime'); cue(Wd('shadow', 15), 'flap', { dur: 1.6 }); cue(Wd('run', 16), 'swish');

  // ── 11 · centuries: an old quill float, a quote card ────────────────────
  add({ id: 'quote', at: cut(17), note: 'dark mirror, a quill float: 370+ YEARS, 1653 quote', draw(lt, d, t, blit) {
    idle(t, { line: false });
    [R.float, R.line.mesh, R.hook, ...R.weights].forEach((o) => (o.visible = false)); [Q.float, Q.line.mesh, Q.hook, ...Q.weights].forEach((o) => (o.visible = true));
    const q = V3(BOB.x - 0.9, 0, BOB.z + 1.0);
    const dip = Wd('quiet', 20); const pull = seg(t, dip - 0.2, dip + 0.6);
    Q.update({ at: V3(q.x, Math.sin(t * 1.4) * 0.006 - Math.sin(pull * Math.PI) * 0.05, q.z), tilt: 0.02 + Math.sin(t) * 0.03, t });
    P.water.clearRings(); P.water.ring(q.x, q.z, cut(17) + 0.1, 0.5); P.water.ring(q.x, q.z, dip, 0.8);
    MEDIUM.uAirDen.value = 0.012;
    const k = eio(lt / d);
    shoot(V3(q.x + 0.55, 0.3, q.z + 1.0), V3(q.x + 0.35, 0.24, q.z + 0.85), V3(q.x, 0.02, q.z), null, k, { fov: 38, focus: 1.1, aperture: 0.004, maxblur: 0.014, sat: 0.7, exposure: 0.85, warm: 0.02, t });
    MEDIUM.uAirDen.value = 0.006;
    [R.float, R.line.mesh, R.hook, ...R.weights].forEach((o) => (o.visible = true)); [Q.float, Q.line.mesh, Q.hook, ...Q.weights].forEach((o) => (o.visible = false));
    blit();
    pill('370+ YEARS', { k: life(t, Wd('centuries', 17) - 0.1, cut(18) + 0.05), y: 280 });
    quoteCard({ year: '1653 · IZAAK WALTON', text: '“Study to be *quiet.”', k: life(t, Wd('In', 18) - 0.1, cut(21) + 0.05, 0.5, 0.35), y: 300, size: 76 });
  } });
  cue(cut(17), 'whoosh', { gain: 0.4 }); cue(Wd('centuries', 17), 'chime'); cue(Wd('In', 18), 'page'); cue(Wd('quiet', 20), 'plop', { gain: 0.6 });

  // ── 12 · the save-it card ───────────────────────────────────────────────
  const ROWS = [
    { word: 'CROUCH LOW', tone: 'blue', sub: 'Stay under the window\'s edge', icon: ICONS.crouch },
    { word: 'STEP SOFT', tone: 'amber', sub: 'Boots shout through the mud', icon: ICONS.boot },
    { word: 'SUN IN FACE', tone: 'amber', sub: 'Your shadow falls behind you', icon: ICONS.shadow },
    { word: 'STAY QUIET', tone: 'lime', sub: 'Walton was right', icon: ICONS.quiet },
  ];
  add({ id: 'recap', at: cut(21), note: 'blurred bank behind, the save-it card lights row by row', noCaption: true, draw(lt, d, t, blit) {
    idle(t, { crouch: 1, line: true });
    const head = ANG.clone().add(V3(0, 0.9, 0)), k = eio(lt / d);
    shoot(ANG.clone().addScaledVector(TOW, 3.6).add(V3(1.6, 0.8, 0)), ANG.clone().addScaledVector(TOW, 3.2).add(V3(1.4, 0.7, 0)), head, null, k, { fov: 44, focus: 4, aperture: 0.002, t });
    blitBlur(GL, 18, 0.55);
    const marks = [Wd('crouch', 21), Wd('soft', 21), Wd('sun', 21), Wd('face', 21) + 0.25];
    let lit = 0; marks.forEach((m) => { lit += seg(t, m - 0.1, m + 0.25); });
    recap({ title: ['Stay', 'invisible'], rows: ROWS, lit, footer: 'Save it for your next trip', saved: seg(t, Wd('Save', 22), Wd('Save', 22) + 0.4), t, k: life(t, cut(21), cut(23) + 0.1, 0.45, 0.35) });
  } });
  cue(cut(21), 'page'); [Wd('crouch', 21), Wd('soft', 21), Wd('sun', 21), Wd('face', 21) + 0.25].forEach((m) => cue(m, 'tick')); cue(Wd('Save', 22), 'chime');

  // ── 13 · back to the float: the bite nobody saw coming ──────────────────
  add({ id: 'end', at: cut(23), note: 'the opening framing again: the float goes under, FISH ON', draw(lt, d, t, blit) {
    const bite = Wd('coming', 23), dn = eio(seg(t, bite - 0.15, bite + 0.35));
    P.water.clearRings(); P.water.ring(BOB.x, BOB.z, cut(23), 0.4); P.water.ring(BOB.x, BOB.z, bite, 0.9); P.water.ring(BOB.x, BOB.z, bite + 0.25, 0.7);
    idle(t, { dip: -dn * 0.16, nibble: dn > 0 ? 0 : 0.6 * Math.max(0, Math.sin(t * 7)), fx: BOB.x - 0.25 + dn * 0.1, fy: -0.8 - dn * 0.12, amp: 0.5 + dn * 0.8, speed: 0.6 + dn * 1.6 });
    const k = eio(lt / d);
    shoot(V3(BOB.x + 0.42, 0.22, BOB.z + 0.95), V3(BOB.x + 0.3, 0.14, BOB.z + 0.72), V3(BOB.x, 0.0, BOB.z), V3(BOB.x, -0.02, BOB.z), k, { fov: 34, focus: 0.85, aperture: 0.004, maxblur: 0.012, t });
    blit();
    chip('FISH ON', { tone: 'amber', icon: ICONS.under, t, k: life(t, bite + 0.05, T.dur + 1, 0.35, 0.3) });
  } });
  cue(Wd('coming', 23), 'plop', { gain: 1 }); cue(Wd('coming', 23) + 0.05, 'splash');

  return { shots: S, cues: CUES };
}
