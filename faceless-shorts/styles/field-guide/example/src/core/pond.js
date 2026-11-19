// The Field Guide world: a quiet pond at golden hour, built once and filmed from everywhere (above the water, at
// the waterline, under it). Water level is y = 0. The lake is an ellipse (LAKE), the far bank is at z ≈ -14, a wooden
// dock runs out from the right bank, weeds grow on the left, trees ring everything.
//   const P = pond(E, opts)  -> { scene, sun, water, rings, bank(x, z), update(t, cam), snell(renderer, at) }
//   groundY(x, z)            terrain height (negative = lake floor)
//   waterline(ctx, cam)      the bright meniscus line for split shots (2D, call after blit)
import * as THREE from 'three';
import { medium, mediumMaterial, MEDIUM, MEDIUM_GLSL, SHADOW, W, H } from './engine.js';

export const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const mat = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, h = (a, b) => rnd(a * 57.3 + b * 131.9);
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v;
}
const fbm = (x, z) => vnoise(x, z) * 0.6 + vnoise(x * 2.3, z * 2.3) * 0.3 + vnoise(x * 5.1, z * 5.1) * 0.1;

export const LAKE = { rx: 11, rz: 8, zc: -5, depth: 2.2 };
/** 0 at the shoreline, < 1 inside the lake */
export const lakeD = (x, z) => Math.hypot(x / LAKE.rx, (z - LAKE.zc) / LAKE.rz) + (fbm(x * 0.15, z * 0.15) - 0.5) * 0.08;
export function groundY(x, z) {
  const d = lakeD(x, z);
  if (d < 1) return -0.06 - (LAKE.depth - 0.06) * smooth(0.97, 0.42, d) + (fbm(x * 0.6, z * 0.6) - 0.5) * 0.25 * smooth(0.95, 0.6, d);
  return -0.06 + 0.42 * smooth(1.0, 1.09, d) + 0.5 * smooth(1.3, 2.4, d) + (fbm(x * 0.3, z * 0.3) - 0.5) * 0.3 * smooth(1.1, 1.6, d);
}

// ---------- shared pieces ----------
/** a tapered, gently curved blade (grass, reed, weed): height 1, base width 1 (scaled per instance) */
function bladeGeo(segs = 4, bend = 0.25) {
  const pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const y = i / segs, w = 0.5 * (1 - y * 0.92), z = bend * y * y;
    pos.push(-w, y, z, w, y, z);
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** swaying instanced material: tips move, roots stay (amp in metres at the tip, speed in rad/s) */
function swayMat(o, amp = 0.06, speed = 1.6) {
  const m = mat({ side: THREE.DoubleSide, ...o });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = MEDIUM.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 o = vec3(0.0);
      #ifdef USE_INSTANCING
        o = instanceMatrix[3].xyz;
      #endif
        float k = position.y * position.y;
        transformed.x += sin(uTime * ${speed.toFixed(3)} + o.x * 1.7 + o.z * 0.9) * ${amp.toFixed(3)} * k;
        transformed.z += cos(uTime * ${(speed * 0.8).toFixed(3)} + o.x * 0.7 + o.z * 1.3) * ${(amp * 0.6).toFixed(3)} * k; }`);
  };
  m.customProgramCacheKey = () => 'sway' + amp + speed;
  return m;
}
function instanced(geo, material, list, cast = true) {
  const im = new THREE.InstancedMesh(geo, material, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  list.forEach((it, i) => {
    e.set(it.rx || 0, it.ry || 0, it.rz || 0); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1));
    im.setMatrixAt(i, m4); if (it.col) im.setColorAt(i, c.set(it.col));
  });
  im.castShadow = cast; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  return im;
}

// ---------- sky ----------
function sky(scene, { top = '#7C89C6', mid = '#C9B8C8', horizon = '#F5D196', sunDir }) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color(top) }, uMid: { value: new THREE.Color(mid) }, uHor: { value: new THREE.Color(horizon) }, uSun: { value: sunDir.clone().normalize() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uTop, uMid, uHor, uSun; varying vec3 vD;
      void main(){ float y = max(vD.y, 0.0); vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.18, y)); c = mix(c, uTop, smoothstep(0.15, 0.7, y));
        float s = max(dot(vD, uSun), 0.0); c += vec3(1.0, 0.85, 0.6) * (pow(s, 12.0) * 0.35 + pow(s, 400.0) * 1.5);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  m.userData.noMedium = true;
  const s = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), m); s.renderOrder = -10; scene.add(s); return s;
}

// ---------- terrain ----------
function terrain(scene) {
  const g = new THREE.PlaneGeometry(140, 120, 280, 240); g.rotateX(-Math.PI / 2); g.translate(0, 0, -20);
  const p = g.attributes.position, cols = [], c = new THREE.Color(), a = new THREE.Color(), b = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = groundY(x, z); p.setY(i, y);
    const n = fbm(x * 0.4, z * 0.4), d = lakeD(x, z);
    if (y < -0.02) { a.set('#DCCFAE'); b.set('#BFB08C'); c.copy(a).lerp(b, smooth(-0.3, -2.6, y)).multiplyScalar(0.9 + n * 0.2); }
    else { a.set('#8E8A43'); b.set('#5F6A2E'); c.copy(a).lerp(b, smooth(1.05, 1.5, d) * 0.7 + n * 0.3); if (d < 1.03) c.lerp(new THREE.Color('#6E6440'), 0.5); }
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat({ vertexColors: true, roughness: 1 })); m.receiveShadow = true; m.castShadow = true; scene.add(m); return m;
}

// ---------- the dock ----------
function dock(scene, { x0 = 1.05, x1 = 3.05, zBank = -12.8, zEnd = -1.2, deckY = 0.92 } = {}) {
  const g = new THREE.Group(), wood = mat({ color: '#80705C', roughness: 0.95 }), post = mat({ color: '#9A8E78', roughness: 0.95 }), dark = mat({ color: '#5E5244' });
  const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  let k = 0;
  for (let z = zEnd; z > zBank; z -= 0.31, k++) {                       // planks across, ragged left ends (the saw-tooth shadow)
    const left = x0 - [0.32, 0.12, 0.0, 0.22, 0.05][k % 5], right = x1 + rnd(k) * 0.06;
    const b = box(right - left, 0.06, 0.28, wood, (left + right) / 2, deckY, z); b.rotation.y = (rnd(k * 3) - 0.5) * 0.02;
  }
  [x0 + 0.15, x1 - 0.15, (x0 + x1) / 2].forEach((x) => box(0.12, 0.18, zEnd - zBank, dark, x, deckY - 0.12, (zEnd + zBank) / 2));
  for (let z = zEnd - 0.1; z > zBank + 0.5; z -= 2.2) [x0 + 0.1, x1 - 0.1].forEach((x, j) => {
    const yb = groundY(x, z) - 0.3, h = deckY + 0.9 - yb;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, h, 14), post); c.position.set(x, yb + h / 2, z); c.castShadow = c.receiveShadow = true; g.add(c);
    if (j === 1 || z > zEnd - 1) box(0.1, 0.1, 0.1, dark, x, deckY + 0.92, z);
  });
  box(0.08, 0.08, zEnd - zBank, wood, x1 - 0.1, deckY + 0.85, (zEnd + zBank) / 2);   // hand rail (right side only)
  scene.add(g); return g;
}

// ---------- plants ----------
function bankGrass(scene, n = 9000, clear = []) {
  const list = [], P = ['#C2AF62', '#A99A50', '#8D8C45', '#B9A55A', '#7C7F3C', '#D0BD72'];
  for (let i = 0; i < n; i++) {
    const a = rnd(i * 1.3) * Math.PI * 2, r = 1.0 + Math.pow(rnd(i * 2.7), 1.6) * 0.5;
    const x = Math.cos(a) * LAKE.rx * r, z = LAKE.zc + Math.sin(a) * LAKE.rz * r;
    if (z > 4 || (x > 0.8 && x < 3.4 && z < -11.5) || clear.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r)) continue;
    const y = groundY(x, z); if (y < 0.02) continue;
    const tall = 0.45 + rnd(i * 4.1) * 0.75 * (r < 1.15 ? 1.2 : 0.8);
    list.push({ x, y: y - 0.02, z, sx: 0.05 + rnd(i) * 0.03, sy: tall, sz: 1, ry: rnd(i * 5.9) * 6.28, rz: (rnd(i * 6.1) - 0.5) * 0.3, col: P[i % P.length] });
  }
  scene.add(instanced(bladeGeo(4, 0.18), swayMat({ roughness: 1 }, 0.05, 1.4), list, false));
}
function cattails(scene, spots) {
  const blades = [], heads = [];
  spots.forEach(([cx, cz, n], s) => {
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd(s * 99 + i) - 0.5) * 1.6, z = cz + (rnd(s * 77 + i * 3) - 0.5) * 1.2, y = Math.max(groundY(x, z), -0.4), h = 1.4 + rnd(i * 2.2 + s) * 0.9;
      blades.push({ x, y, z, sx: 0.04, sy: h, ry: rnd(i * 9 + s) * 6.28, rz: (rnd(i * 4.3) - 0.5) * 0.18, col: ['#6F7A3A', '#8A8A45', '#5C6A33'][i % 3] });
      if (i % 3 === 0) heads.push({ x, y: y + h * 0.82, z, sx: 0.05, sy: 0.22, sz: 0.05, col: '#5A3A24' });
    }
  });
  scene.add(instanced(bladeGeo(5, 0.08), swayMat({ roughness: 1 }, 0.06, 1.1), blades, true));
  scene.add(instanced(new THREE.CapsuleGeometry(0.5, 1, 4, 8), mat({ roughness: 1 }), heads, true));
}
function weeds(scene, spots) {
  const list = [], P = ['#4F6E38', '#5E7D3F', '#3F5B30', '#6C8A46'];
  spots.forEach(([cx, cz, n, rad = 1.2], s) => {
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd(s * 31 + i * 1.7) - 0.5) * 2 * rad, z = cz + (rnd(s * 17 + i * 2.9) - 0.5) * 2 * rad, y = groundY(x, z);
      if (y > -0.2) continue;
      const h = Math.min(-y - 0.05, (-y) * (0.55 + rnd(i * 3.3 + s) * 0.45));
      list.push({ x, y, z, sx: 0.07 + rnd(i) * 0.05, sy: h, ry: rnd(i * 7.7) * 6.28, rz: (rnd(i * 2.1) - 0.5) * 0.25, col: P[i % P.length] });
    }
  });
  scene.add(instanced(bladeGeo(6, 0.2), swayMat({ roughness: 1 }, 0.12, 0.9), list, true));
}

/** trees: tapered trunks + branches + clouds of small leaf cards (one InstancedMesh each for the whole forest) */
export function forest(scene, spots, { seed = 1 } = {}) {
  const trunks = [], branches = [], leaves = [], cores = [];
  const LEAF = ['#2C4524', '#36532A', '#445F2E', '#55703A', '#24381F', '#5F7A3C', '#3B4F26'];
  spots.forEach(([x, z, h = 7], s) => {
    s += seed * 1000; const y = groundY(x, z) - 0.1, r = 0.12 + h * 0.022;
    trunks.push({ x, y: y + h * 0.5, z, sx: r, sy: h, sz: r, rz: (rnd(s) - 0.5) * 0.06, col: ['#5A5249', '#4B443D', '#6A6157'][s % 3] });
    const nb = 3 + Math.floor(rnd(s * 2) * 3);
    for (let b = 0; b < nb; b++) {
      const by = y + h * (0.45 + 0.4 * rnd(s * 3 + b)), a = rnd(s * 5 + b) * 6.28, L = h * (0.18 + 0.12 * rnd(s * 7 + b));
      branches.push({ x: x + Math.cos(a) * L * 0.35, y: by + L * 0.3, z: z + Math.sin(a) * L * 0.35, sx: r * 0.4, sy: L, sz: r * 0.4, ry: -a, rz: -0.95, col: '#4E473F' });
    }
    const blobs = 5 + Math.floor(rnd(s * 11) * 4);
    for (let b = 0; b < blobs; b++) {
      const a = rnd(s * 13 + b) * 6.28, rr = h * 0.18 * rnd(s * 17 + b), cy = y + h * (0.62 + 0.38 * rnd(s * 19 + b)), cx = x + Math.cos(a) * rr, cz = z + Math.sin(a) * rr, R = h * (0.12 + 0.07 * rnd(s * 23 + b));
      cores.push({ x: cx, y: cy, z: cz, sx: R * 0.78, sy: R * 0.6, sz: R * 0.78, col: '#22341C' });
      for (let i = 0; i < 200; i++) {
        const u = rnd(s * 29 + b * 131 + i * 1.1) * 6.28, v = Math.acos(2 * rnd(s * 31 + b * 137 + i * 1.3) - 1), q = Math.cbrt(rnd(s * 37 + b * 139 + i * 1.7));
        leaves.push({ x: cx + Math.sin(v) * Math.cos(u) * R * q, y: cy + Math.cos(v) * R * q * 0.75, z: cz + Math.sin(v) * Math.sin(u) * R * q, s: 0.3 + rnd(i * 3.1 + s) * 0.3, rx: rnd(i * 5.3 + b) * 6.28, ry: rnd(i * 7.1 + s) * 6.28, rz: rnd(i * 2.3) * 6.28, col: LEAF[(i + b * 3 + s) % LEAF.length] });
      }
    }
  });
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.5, 0, 0.32, 0, 0, 0, 0.5, 0, -0.32, 0, 0], 3)); leafGeo.setIndex([0, 1, 2, 0, 2, 3]); leafGeo.computeVertexNormals();
  scene.add(instanced(new THREE.CylinderGeometry(0.75, 1, 1, 9), mat({ roughness: 1 }), trunks, true));
  scene.add(instanced(new THREE.CylinderGeometry(0.5, 1, 1, 6).translate(0, 0, 0), mat({ roughness: 1 }), branches, true));
  scene.add(instanced(leafGeo, mat({ roughness: 0.85, side: THREE.DoubleSide }), leaves, true));
  scene.add(instanced(new THREE.IcosahedronGeometry(1, 1), mat({ roughness: 1, flatShading: true }), cores, true));
}
export function rock(s = 1, col = '#30312D', seed = 3) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); v.multiplyScalar(0.8 + rnd(seed * 7 + Math.round(v.x * 9) * 3 + Math.round(v.y * 7) * 5 + Math.round(v.z * 5)) * 0.35); v.y *= 0.7; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat({ color: col, flatShading: true, roughness: 1 })); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; return m;
}

// ---------- light shafts under the water ----------
function shafts(scene, sunDir, n = 9) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: MEDIUM.uTime, uK: { value: 0.028 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime, uK; varying vec2 vUv; varying vec3 vW;
      void main(){ float x = abs(vUv.x - 0.5) * 2.0; float a = (1.0 - x * x) * smoothstep(0.0, 0.5, vUv.y) * (0.6 + 0.4 * sin(uTime * 0.7 + vW.x * 2.0));
        float d = distance(cameraPosition, vW); a *= smoothstep(0.6, 3.0, d) * (1.0 - smoothstep(9.0, 20.0, d)); if (cameraPosition.y > 0.05) a = 0.0;
        gl_FragColor = vec4(vec3(0.75, 0.95, 0.85) * a * uK, 1.0); }`,
  });
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.25 + rnd(i) * 0.4, 4.5), m);
    const x = -5 + rnd(i * 3.1) * 10, z = -10 + rnd(i * 4.7) * 8;
    p.position.set(x, -2.2, z); p.lookAt(x + sunDir.x, -2.2, z + sunDir.z); p.rotateX(-0.25); p.rotateZ((sunDir.x > 0 ? -1 : 1) * 0.35);
    g.add(p);
  }
  scene.add(g); return g;
}

// ---------- the water surface ----------
// Above the water: ripples + a real planar reflection (rendered each frame with the scene mirrored in y = 0) blended
// over the see-through teal with Fresnel. Below it: Snell's window. Looking up, every ray steeper than the critical
// angle (48.6° from straight up) leaves the water and shows the whole sky squeezed into a circle (a cube render of
// the world above); every flatter ray is mirrored back down (total internal reflection). At the lens line (split
// shots) the surface is edge-on, so it's hidden and waterline() draws the meniscus instead.
const MAX_RINGS = 6;
function waterSurface(scene, renderer) {
  const rt = new THREE.WebGLRenderTarget(Math.round(W * 0.5), Math.round(H * 0.5), { type: THREE.HalfFloatType });
  const cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
  const rings = Array.from({ length: MAX_RINGS }, () => new THREE.Vector4(0, 0, -99, 0));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, side: THREE.DoubleSide,
    uniforms: { ...MEDIUM, tRefl: { value: rt.texture }, tCube: { value: cube.texture }, uTexM: { value: new THREE.Matrix4() }, uRings: { value: rings }, uRough: { value: 1 }, uSunDir: { value: new THREE.Vector3(0.5, 0.6, -0.4).normalize() } },
    vertexShader: `uniform mat4 uTexM; varying vec3 vW; varying vec4 vR;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vR = uTexM * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D tRefl; uniform samplerCube tCube; uniform vec4 uRings[${MAX_RINGS}]; uniform float uTime, uRough; uniform vec3 uSunDir;
      varying vec3 vW; varying vec4 vR;
      ${MEDIUM_GLSL}
      void main(){
        vec2 p = vW.xz; float t = uTime;
        vec2 s = vec2(0.0);                                     // surface slope: soft wind ripples + rings
        s += vec2(cos(p.x * 3.1 + t * 1.3), cos(p.y * 2.7 - t * 1.1)) * 0.012;
        s += vec2(cos(p.x * 7.3 - p.y * 4.1 + t * 2.1), cos(p.y * 8.9 + p.x * 3.3 + t * 1.7)) * 0.006;
        s *= uRough; float crest = 0.0;
        for (int i = 0; i < ${MAX_RINGS}; i++) {
          vec4 r = uRings[i]; float age = t - r.z; if (age < 0.0 || age > 3.0) continue;
          vec2 dv = p - r.xy; float d = length(dv) + 1e-4; float R = 0.05 + age * 0.32; float x = (d - R);
          float e = exp(-age * 1.1) * r.w * exp(-x * x * 900.0);
          s += dv / d * cos(x * 70.0) * e * 0.35; crest += e * max(0.0, sin(x * 70.0 + 1.2));
        }
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 V = normalize(vW - cameraPosition); vec3 col; float a = 1.0;
        if (cameraPosition.y > uWaterY) {
          vec2 uv = vR.xy / vR.w + n.xz * 0.03;
          vec3 refl = texture2D(tRefl, uv).rgb;
          float fr = 0.12 + 0.88 * pow(1.0 - max(dot(-V, n), 0.0), 4.0);
          vec3 under = uDeepCol * 0.6;
          col = mix(under, refl, clamp(0.55 + fr * 0.5, 0.0, 1.0));
          col += vec3(1.0, 0.92, 0.78) * pow(max(dot(reflect(V, n), uSunDir), 0.0), 220.0) * 2.0;
          col += vec3(0.95) * crest * 0.22;
          a = clamp(0.8 + fr * 0.4 + crest * 0.5, 0.0, 1.0);
        } else {
          vec3 N = normalize(vec3(n.x, -1.0, n.z));
          float sinI = length(cross(-V, vec3(0.0, -1.0, 0.0))) * 1.333;
          vec3 Rf = refract(V, N, 1.333);                  // water → air
          vec3 sky = dot(Rf, Rf) > 0.0 ? textureCube(tCube, vec3(-Rf.x, Rf.y, Rf.z)).rgb : vec3(0.0);
          vec3 tir = mix(uWaterCol, uDeepCol, 0.55) * (0.85 + 0.3 * (n.x + n.z) * 8.0);
          float win = smoothstep(1.0, 0.95, sinI);
          col = mix(tir, sky * 1.05 + vec3(0.05), win) + vec3(0.9, 1.0, 0.95) * smoothstep(0.93, 0.995, sinI) * win * 0.35;
          col += vec3(0.9) * crest * 0.4;
        }
        col = mediumFog(col, vW);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 120, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, -20), m);
  mesh.renderOrder = 2; scene.add(mesh);
  const cubeCam = new THREE.CubeCamera(0.05, 500, cube); scene.add(cubeCam);
  const virt = new THREE.PerspectiveCamera(), clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  return {
    mesh, rings, material: m, cube,
    /** a ring of ripples at (x, z) starting at time t0 (amp 0..1.5) */
    ring(x, z, t0, amp = 1) { const r = rings.reduce((o, q) => (q.z < o.z ? q : o)); r.set(x, z, t0, amp); },
    clearRings() { rings.forEach((r) => r.set(0, 0, -99, 0)); },
    reflect(cam) {
      const wy = MEDIUM.uWaterY.value;
      virt.copy(cam); virt.position.set(cam.position.x, 2 * wy - cam.position.y, cam.position.z);
      const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = -f.y;
      virt.up.set(0, 1, 0); virt.lookAt(virt.position.clone().add(f)); virt.updateMatrixWorld(); virt.projectionMatrix.copy(cam.projectionMatrix);
      m.uniforms.uTexM.value.copy(bias).multiply(virt.projectionMatrix).multiply(virt.matrixWorldInverse);
      clip.constant = -wy + 0.005;
      const saveY = MEDIUM.uWaterY.value, vis = mesh.visible;
      mesh.visible = false; MEDIUM.uWaterY.value = -1e4; renderer.clippingPlanes = [clip];
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, virt); renderer.setRenderTarget(null);
      renderer.clippingPlanes = []; MEDIUM.uWaterY.value = saveY; mesh.visible = vis;
    },
    /** re-render the world above the water as seen from (x, z) (for Snell's window) */
    snell(at) {
      mesh.visible = false; cubeCam.position.set(at.x, 0.03, at.z); const saveY = MEDIUM.uWaterY.value; MEDIUM.uWaterY.value = -1e4;
      cubeCam.update(renderer, scene); MEDIUM.uWaterY.value = saveY; mesh.visible = true;
    },
  };
}

// ---------- the whole pond ----------
export function pond(E, { sun = [10, 16, -8], forestSeed = 1, clearings = [] } = {}) {
  const scene = new THREE.Scene();
  const sunDir = new THREE.Vector3(...sun).normalize();
  sky(scene, { sunDir });
  scene.environment = E.envMap; scene.environmentIntensity = 0.14;
  const key = new THREE.DirectionalLight('#FFD394', 4.3); key.position.set(sun[0], sun[1], sun[2] - 4); key.target.position.set(0, 0, -4);
  key.castShadow = true; key.shadow.mapSize.set(SHADOW, SHADOW); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.radius = 4;
  Object.assign(key.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 }); key.shadow.camera.updateProjectionMatrix();
  scene.add(key, key.target);
  scene.add(new THREE.HemisphereLight('#BFC6E0', '#5A5430', 0.7));

  terrain(scene);
  const dk = dock(scene);
  bankGrass(scene, 9000, clearings);
  cattails(scene, [[-7, -11.6, 18], [5.5, -11.4, 14], [-10.5, -6, 12], [10.6, -4, 10], [-9, 0.5, 10]]);
  weeds(scene, [[-2.5, -5.0, 110, 1.0], [-3.3, -7.6, 110, 1.3], [-2.2, -10.2, 70, 1.3], [4.4, -8.0, 50, 1.1], [-4.6, -2.6, 80, 1.4]]);
  const trees = [];
  for (let i = 0; i < 70; i++) {
    const a = -0.15 + rnd(i * 2.3 + forestSeed) * (Math.PI + 0.3), r = 1.18 + rnd(i * 5.1) * 0.9;
    const x = -Math.cos(a) * LAKE.rx * r * 1.05, z = LAKE.zc - Math.sin(a) * LAKE.rz * r - 1.5;
    trees.push([x, z, 6 + rnd(i * 3.3) * 6]);
  }
  for (let i = 0; i < 40; i++) trees.push([-30 + rnd(i * 8.1) * 60, -30 - rnd(i * 6.7) * 25, 8 + rnd(i * 2.9) * 6]);
  for (let i = 0; i < 18; i++) trees.push([(i % 2 ? 1 : -1) * (19 + rnd(i * 4.4) * 10), -2 + rnd(i * 3.8) * 12, 7 + rnd(i) * 5]);
  forest(scene, trees, { seed: forestSeed });
  const rocks = [];
  [[-2.2, -13.6, 0.9], [6.2, -12.6, 0.6], [-10.5, -9, 0.8]].forEach(([x, z, s], i) => { const r = rock(s, '#2F302C', i + 2); r.position.set(x, groundY(x, z) + s * 0.25, z); r.rotation.y = i; scene.add(r); rocks.push(r); });
  shafts(scene, sunDir);
  medium(scene);
  const water = waterSurface(scene, E.renderer);
  water.material.uniforms.uSunDir.value.copy(sunDir);

  scene.userData.beforeRender = (renderer, cam) => {
    const y = cam.position.y - MEDIUM.uWaterY.value;
    water.mesh.visible = Math.abs(y) > 0.04;
    if (y > 0.04) water.reflect(cam);
  };
  return {
    scene, sun: key, sunDir, water, dock: dk, rocks,
    /** ground height on the bank (for placing people and props) */
    bank: groundY,
    /** add more things after building: they get the two-medium fog */
    add(...objs) { objs.forEach((o) => { scene.add(o); medium(o); }); },
  };
}

/** screen-space y of the waterline for a level camera sitting at the surface (split shot) */
export function horizonY(cam) {
  const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; f.normalize();
  const p = cam.position.clone().addScaledVector(f, 2000); p.y = MEDIUM.uWaterY.value; p.project(cam);
  return (1 - p.y) / 2 * H;
}
/** the bright meniscus + the thin glassy band under it, drawn over a split shot (2D, after blit) */
export function waterline(ctx, cam, a = 1) {
  if (Math.abs(cam.position.y - MEDIUM.uWaterY.value) > 0.04) return;
  const y = horizonY(cam);
  ctx.save(); ctx.globalAlpha = a;
  let g = ctx.createLinearGradient(0, y - 3, 0, y + 26); g.addColorStop(0, 'rgba(235,240,232,0)'); g.addColorStop(0.1, 'rgba(235,242,236,0.95)'); g.addColorStop(0.24, 'rgba(190,215,208,0.55)'); g.addColorStop(1, 'rgba(120,170,160,0)');
  ctx.fillStyle = g; ctx.fillRect(0, y - 3, W, 29);
  g = ctx.createLinearGradient(0, y - 10, 0, y + 1); g.addColorStop(0, 'rgba(255,240,210,0)'); g.addColorStop(1, 'rgba(255,240,210,0.25)');
  ctx.fillStyle = g; ctx.fillRect(0, y - 10, W, 11);
  ctx.restore();
}
export { mediumMaterial };
