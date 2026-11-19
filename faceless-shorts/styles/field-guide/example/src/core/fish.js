// Fish: a sunfish-shaped body (deep, flat, blunt head) with painted bars, see-through fins and a bending swim.
// Local axes: +x = forward (the mouth), +y = up, z = the flank you see. Origin = the middle of the body.
//   const f = new Fish({ len, look })   f.at(x, y, z, yaw, pitch)   f.swim(t, { speed, amp, turn })   f.glowLine(k)
// look: 'sunfish' (olive back, gold flanks, orange belly, dark bars: the hero) · 'minnow' (silver, small) · 'perch'
import * as THREE from 'three';
import { mediumMaterial } from './engine.js';

const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const LOOKS = {
  sunfish: { back: '#3B4724', flank: '#8E8238', flank2: '#A88F3E', belly: '#D98E45', bars: '#2F3420', barN: 7, fin: '#5C5A30', gill: '#1E2A2A', depth: 0.5, width: 0.16 },
  perch: { back: '#4C5A2B', flank: '#B7A64A', flank2: '#CDB55A', belly: '#E8D6A0', bars: '#2B331E', barN: 6, fin: '#C86A3A', gill: '#2B331E', depth: 0.34, width: 0.15 },
  minnow: { back: '#5B6A63', flank: '#B9C2B9', flank2: '#D6DCD3', belly: '#EEF0EA', bars: '#6E7A72', barN: 0, fin: '#9AA59C', gill: '#55625C', depth: 0.26, width: 0.13 },
};

function skin(L, seed) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);                        // v: 0 = back, 0.5 = belly, 1 = back again
  gr.addColorStop(0, L.back); gr.addColorStop(0.2, L.flank); gr.addColorStop(0.36, L.flank2); gr.addColorStop(0.5, L.belly);
  gr.addColorStop(0.64, L.flank2); gr.addColorStop(0.8, L.flank); gr.addColorStop(1, L.back);
  g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,240,190,${0.05 + rnd(i + seed) * 0.08})`; g.fillRect(rnd(i * 3.1 + seed) * 512, rnd(i * 5.7) * 256, 3, 2); }   // scale sparkle
  g.fillStyle = L.bars;
  for (let b = 0; b < L.barN; b++) {                                      // vertical bars, wavy, fading to the belly
    const u = 0.22 + b * (0.58 / Math.max(1, L.barN - 1));
    [[0, 0.36], [0.64, 1]].forEach(([v0, v1]) => {
      g.globalAlpha = 0.75; g.beginPath();
      const x = u * 512, w = 15 + rnd(b + seed) * 8;
      g.moveTo(x - w / 2, v0 * 256);
      for (let k = 0; k <= 8; k++) { const v = v0 + (v1 - v0) * k / 8; g.lineTo(x - w / 2 + Math.sin(k * 1.7 + b) * 5, v * 256); }
      for (let k = 8; k >= 0; k--) { const v = v0 + (v1 - v0) * k / 8; g.lineTo(x + w / 2 + Math.sin(k * 1.3 + b) * 5, v * 256); }
      g.fill();
    });
  }
  g.globalAlpha = 1;
  const fade = g.createLinearGradient(0, 0, 0, 256); fade.addColorStop(0.36, 'rgba(0,0,0,0)'); fade.addColorStop(0.5, L.belly); fade.addColorStop(0.64, 'rgba(0,0,0,0)');
  g.fillStyle = fade; g.globalAlpha = 0.8; g.fillRect(0, 0, 512, 256); g.globalAlpha = 1;
  g.fillStyle = L.gill; [0.38, 0.62].forEach((v) => { g.beginPath(); g.ellipse(0.83 * 512, v * 256 - (v < 0.5 ? 12 : -12), 16, 12, 0, 0, 7); g.fill(); });   // the dark "ear" flap
  g.strokeStyle = 'rgba(40,30,20,0.35)'; g.lineWidth = 3; [0.25, 0.75].forEach((v) => { g.beginPath(); g.moveTo(0.86 * 512, v * 256); g.quadraticCurveTo(0.8 * 512, 0.5 * 256, 0.86 * 512, (1 - v) * 256 > 128 ? 0.46 * 256 : 0.54 * 256); g.stroke(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Fish {
  constructor({ len = 0.34, look = 'sunfish', seed = 1 } = {}) {
    const L = LOOKS[look]; this.len = len; this.L = L;
    this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body);
    const N = 40, Mr = 24, pos = [], uv = [], idx = [];
    this.prof = (u) => {                                                  // u: 0 = tail end, 1 = nose. half-height, half-width
      const xs = Math.min(1, Math.abs((u - 0.58) / 0.42)), ex = u > 0.58 ? 1.75 : 2.6, sup = Math.pow(Math.max(0, 1 - Math.pow(xs, ex)), 1 / ex);   // blunt superellipse body
      const ped = 0.13 + 0.2 * Math.min(1, u / 0.22);                                                                     // the narrow tail stalk
      const h = u < 0.58 ? Math.max(ped, sup) : sup, w = (u < 0.58 ? Math.max(ped * 0.6, sup) : Math.pow(sup, 0.8));
      return [Math.max(0.06, h) * L.depth * len * 0.5, Math.max(0.04, w) * L.width * len * 0.5];
    };
    for (let i = 0; i <= N; i++) {
      const u = i / N, x = (u - 0.5) * len, [hh, ww] = this.prof(u);
      for (let j = 0; j <= Mr; j++) { const a = j / Mr * Math.PI * 2; pos.push(x, Math.cos(a) * hh, Math.sin(a) * ww); uv.push(u, j / Mr); if (i < N && j < Mr) { const p = i * (Mr + 1) + j; idx.push(p, p + Mr + 1, p + 1, p + 1, p + Mr + 1, p + Mr + 2); } }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    this.base = Float32Array.from(pos);
    const skinMat = mediumMaterial(new THREE.MeshStandardMaterial({ map: skin(L, seed), roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide }));
    this.mesh = new THREE.Mesh(geo, skinMat); this.mesh.castShadow = true; this.body.add(this.mesh);
    const finMat = mediumMaterial(new THREE.MeshStandardMaterial({ color: L.fin, roughness: 0.6, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }));
    // fins: flat shapes, re-bent with the body every frame
    const fin = (pts) => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(([x, y]) => s.lineTo(x, y)); const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 4), finMat); m.castShadow = true; this.body.add(m); m.userData.base = Float32Array.from(m.geometry.attributes.position.array); return m; };
    const l = len, hd = L.depth * l * 0.5;
    this.fins = [
      fin([[-0.5 * l, 0], [-0.68 * l, hd * 0.85], [-0.62 * l, 0], [-0.68 * l, -hd * 0.85]]),                                                   // tail
      fin([[-0.32 * l, hd * 0.55], [-0.2 * l, hd * 1.25], [0.0, hd * 1.32], [0.12 * l, hd * 1.18], [0.22 * l, hd * 0.85], [0.2 * l, hd * 0.7], [-0.3 * l, hd * 0.5]]),   // dorsal
      fin([[-0.3 * l, -hd * 0.55], [-0.22 * l, -hd * 1.05], [-0.04 * l, -hd * 0.95], [0.02 * l, -hd * 0.8], [-0.3 * l, -hd * 0.5]]),         // anal
    ];
    this.pecs = [1, -1].map((s) => { const m = fin([[0, 0], [-0.14 * l, 0.05 * l], [-0.17 * l, -0.02 * l], [-0.06 * l, -0.03 * l]]); m.position.set(0.22 * l, -hd * 0.15, s * L.width * l * 0.45); m.rotation.y = s * 0.5; m.userData.side = s; return m; });
    const eyeM = mediumMaterial(new THREE.MeshStandardMaterial({ color: '#0E0F10', roughness: 0.15 })), ringM = mediumMaterial(new THREE.MeshStandardMaterial({ color: '#C79A3A', roughness: 0.4 }));
    this.eyes = [1, -1].map((s) => { const e = new THREE.Group(); const r = l * 0.024; const a = new THREE.Mesh(new THREE.SphereGeometry(r * 1.28, 16, 10), ringM); a.scale.z = 0.4; const b = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), eyeM); b.position.z = s * r * 0.35; e.add(a, b); const [, ew] = this.prof(0.86); e.position.set(0.36 * l, hd * 0.24, s * (ew + r * 0.2)); e.userData.z = ew + r * 0.2; this.body.add(e); return e; });
    { const lip = new THREE.Mesh(new THREE.TorusGeometry(l * 0.03, l * 0.006, 6, 16, Math.PI), mediumMaterial(new THREE.MeshStandardMaterial({ color: '#3A2A1E', roughness: 0.6 }))); lip.position.set(0.47 * l, -hd * 0.08, 0); lip.rotation.set(Math.PI / 2, 0, Math.PI / 2); this.body.add(lip); }
    // the lateral line: a row of glowing dots down each flank (hidden until glowLine(k > 0))
    const dotM = new THREE.MeshBasicMaterial({ color: '#FFD27A', transparent: true, opacity: 0 }); dotM.userData.noMedium = true; this.dotM = dotM;
    this.dots = []; for (let i = 0; i < 18; i++) [1, -1].forEach((s) => { const u = 0.25 + i * 0.035; const d = new THREE.Mesh(new THREE.SphereGeometry(l * 0.009, 8, 6), dotM); d.userData = { u, s }; this.body.add(d); this.dots.push(d); });
    this.phase = seed * 1.7; this.swim(0);
  }
  /** place + orient: yaw (radians, 0 = facing +x), pitch (nose up +) */
  at(x, y, z, yaw = 0, pitch = 0) { this.group.position.set(x, y, z); this.group.rotation.set(0, yaw, pitch, 'YZX'); return this; }
  /** body side-offset for a point at u (0 tail .. 1 nose) */
  _bend(u, t, amp, turn) { const k = Math.pow(1 - u, 2); return Math.sin(t - u * 5.5) * amp * k * this.len + turn * (1 - u) * (1 - u) * this.len * 0.3; }
  /** animate: t = seconds, speed = beats/s factor, amp (0..1.4), turn (-1..1 curls the tail), nibble (0..1 jerks the head) */
  swim(t, { speed = 1, amp = 0.5, turn = 0, nibble = 0 } = {}) {
    const ph = this.phase + t * 7 * speed, A = amp * 0.12, len = this.len;
    const p = this.mesh.geometry.attributes.position, b = this.base;
    for (let i = 0; i < p.count; i++) { const x = b[i * 3], u = x / len + 0.5; p.setXYZ(i, x, b[i * 3 + 1], b[i * 3 + 2] + this._bend(u, ph, A, turn)); }
    p.needsUpdate = true; this.mesh.geometry.computeVertexNormals();
    this.fins.forEach((f) => { const fp = f.geometry.attributes.position, fb = f.userData.base; for (let i = 0; i < fp.count; i++) { const x = fb[i * 3], u = Math.max(-0.2, x / len + 0.5); fp.setXYZ(i, x, fb[i * 3 + 1], this._bend(u, ph, A, turn)); } fp.needsUpdate = true; });
    this.pecs.forEach((m) => { m.rotation.y = m.userData.side * (0.5 + Math.sin(ph * 1.3) * 0.35); });
    this.eyes.forEach((e) => { e.position.z = Math.sign(e.position.z) * e.userData.z + this._bend(0.86, ph, A, turn); });
    this.dots.forEach((d) => { const u = d.userData.u, x = (u - 0.5) * len, [hh, ww] = this.prof(u); d.position.set(x, hh * 0.32, d.userData.s * ww * 0.93 + this._bend(u, ph, A, turn)); });
    this.body.position.x = nibble * 0.06 * len; this.body.rotation.z = nibble * 0.12;
    return this;
  }
  /** light up the lateral line (0..1); pulse = a travelling wave along it */
  glowLine(k, t = 0) { this.dotM.opacity = k; this.dots.forEach((d) => { d.scale.setScalar(1 + 0.6 * k * Math.max(0, Math.sin(t * 9 - d.userData.u * 18))); }); return this; }
  /** world position of the mouth */
  mouth() { return this.group.localToWorld(new THREE.Vector3(0.5 * this.len + 0.01, -0.02 * this.len, 0)); }
}
