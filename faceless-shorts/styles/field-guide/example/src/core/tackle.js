// Tackle: floats, line, weights, hook + worm, rod. All sizes in metres, a little larger than life so they read on a
// phone. Every float's origin is its waterline point (so float.position.y = 0 means "floating, balanced").
//   bobber() · pencil() · quill() · new Line(radius, color) .set([...Vector3]) · hook() · shot() · rod() · rig()
import * as THREE from 'three';
import { mat } from './pond.js';
import { mediumMaterial } from './engine.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const M = (o) => mediumMaterial(mat(o));
const add = (g, geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };

/** the classic round float: red top, white bottom, a peg through it. r = radius */
export function bobber({ r = 0.065, top = '#D9262B', bottom = '#F1EEE6' } = {}) {
  const g = new THREE.Group(), red = M({ color: top, roughness: 0.32 }), white = M({ color: bottom, roughness: 0.4 }), peg = M({ color: '#E9E3D6', roughness: 0.5 });
  add(g, new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), red);
  add(g, new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), white);
  add(g, new THREE.TorusGeometry(r * 1.005, r * 0.05, 8, 40).rotateX(Math.PI / 2), M({ color: '#F6F3EC', roughness: 0.3 }));
  add(g, new THREE.CylinderGeometry(r * 0.16, r * 0.16, r * 0.9, 12), peg, 0, r * 1.25);
  add(g, new THREE.CylinderGeometry(r * 0.12, r * 0.12, r * 0.6, 10), peg, 0, -r * 1.15);
  g.userData = { r, top: V3(0, r * 1.7, 0), bottom: V3(0, -r * 1.45, 0), kind: 'bobber' };
  return g;
}
/** a slim pencil float: white body, orange tip. Origin = where it sits in the water when balanced (most of it under) */
export function pencil({ len = 0.34, r = 0.012, tip = '#F07A2A' } = {}) {
  const g = new THREE.Group(), white = M({ color: '#F2EFE8', roughness: 0.4 }), org = M({ color: tip, roughness: 0.35, emissive: tip, emissiveIntensity: 0.15 });
  const body = new THREE.LatheGeometry([V3(0, -len * 0.72, 0), V3(r * 0.5, -len * 0.62, 0), V3(r, -len * 0.3, 0), V3(r, len * 0.1, 0), V3(r * 0.8, len * 0.2, 0), V3(r * 0.55, len * 0.22, 0)], 20);
  add(g, body, white);
  add(g, new THREE.CylinderGeometry(r * 0.55, r * 0.55, len * 0.06, 14), org, 0, len * 0.25);
  g.userData = { r, top: V3(0, len * 0.28, 0), bottom: V3(0, -len * 0.72, 0), kind: 'pencil', len };
  return g;
}
/** an old-style quill/cork float: tan cigar body with pale stems top and bottom */
export function quill({ len = 0.3, r = 0.034 } = {}) {
  const g = new THREE.Group(), cork = M({ color: '#C9A47E', roughness: 0.85 }), stem = M({ color: '#EDE5D6', roughness: 0.5 });
  const pts = []; for (let i = 0; i <= 16; i++) { const k = i / 16, y = -len * 0.18 + k * len * 0.42; pts.push(V3(r * Math.sin(Math.PI * Math.pow(k, 0.8)), y, 0)); }
  add(g, new THREE.LatheGeometry(pts, 24), cork);
  add(g, new THREE.CylinderGeometry(r * 0.16, r * 0.16, len * 0.3, 10), stem, 0, len * 0.38);
  add(g, new THREE.CylinderGeometry(r * 0.16, r * 0.16, len * 0.3, 10), stem, 0, -len * 0.32);
  g.userData = { r, top: V3(0, len * 0.53, 0), bottom: V3(0, -len * 0.47, 0), kind: 'quill', len };
  return g;
}

/** fishing line: a thin tube through points (rebuilt when the points change). Not a real cable sim: shots shape it. */
export class Line {
  constructor(radius = 0.0028, color = '#EDEDE6') {
    this.r = radius; this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), M({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.12 }));
    this.mesh.castShadow = false; this.mesh.frustumCulled = false;
  }
  set(points, segs = 40) {
    const c = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.mesh.geometry.dispose(); this.mesh.geometry = new THREE.TubeGeometry(c, segs, this.r, 5, false);
    return this;
  }
  /** a sagging line from a to b (sag in metres at the middle) */
  sag(a, b, sag = 0.1, n = 10) {
    const pts = []; for (let i = 0; i <= n; i++) { const k = i / n, p = a.clone().lerp(b, k); p.y -= Math.sin(Math.PI * k) * sag; pts.push(p); }
    return this.set(pts, n * 4);
  }
}

/** a small red hook with a curled worm. Origin = the eye (where the line ties on). wiggle(t) bends the worm */
export function hook() {
  const g = new THREE.Group(), red = M({ color: '#B8232B', roughness: 0.3, metalness: 0.4 }), worm = M({ color: '#D9737E', roughness: 0.55 });
  const shank = new THREE.CatmullRomCurve3([V3(0, 0, 0), V3(0, -0.045, 0), V3(0.004, -0.06, 0), V3(0.02, -0.066, 0), V3(0.03, -0.05, 0), V3(0.028, -0.036, 0)]);
  add(g, new THREE.TubeGeometry(shank, 24, 0.0028, 6, false), red);
  const wm = add(g, new THREE.BufferGeometry(), worm);
  g.userData.wiggle = (t, k = 1) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(V3(0.004 + Math.sin(u * 5 + t * 3) * 0.012 * k + u * 0.012, -0.03 - u * 0.05 + Math.cos(u * 4 + t * 2.4) * 0.008 * k, Math.sin(u * 3 + t * 2) * 0.008)); }
    wm.geometry.dispose(); wm.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0065, 8, false);
  };
  g.userData.wiggle(0);
  return g;
}
/** a split-shot weight (a little grey ball pinched on the line) */
export function shot(r = 0.011) { const g = new THREE.Group(); add(g, new THREE.SphereGeometry(r, 16, 12), M({ color: '#5F6266', roughness: 0.35, metalness: 0.6 })); return g; }

/** a rod with a reel and cork handle. Origin = the hand grip; the rod points along +y; userData.tip = local tip */
export function rod({ len = 2.2 } = {}) {
  const g = new THREE.Group(), blank = M({ color: '#24262B', roughness: 0.4 }), cork = M({ color: '#B58E62', roughness: 0.9 }), reel = M({ color: '#3A3D44', roughness: 0.35, metalness: 0.6 }), gold = M({ color: '#C9A15A', roughness: 0.35, metalness: 0.7 });
  add(g, new THREE.CylinderGeometry(0.004, 0.012, len, 8), blank, 0, len / 2 + 0.05);
  add(g, new THREE.CylinderGeometry(0.016, 0.016, 0.34, 10), cork, 0, -0.05);
  const rl = new THREE.Group(); rl.position.set(0, 0.16, 0.045); g.add(rl);
  add(rl, new THREE.CylinderGeometry(0.035, 0.035, 0.03, 18).rotateX(Math.PI / 2), reel);
  add(rl, new THREE.CylinderGeometry(0.018, 0.018, 0.034, 12).rotateX(Math.PI / 2), gold, 0, 0, 0.005);
  add(rl, new THREE.BoxGeometry(0.008, 0.05, 0.008), reel, 0, 0.0, -0.03);
  g.userData = { tip: V3(0, len + 0.05, 0), reel: rl };
  return g;
}

/**
 * The float rig: float + line down to the weights and hook. Call rig.update({ float, hook }) every frame with world
 * positions: float = where the float's waterline point is, hook = where the hook eye is (default: straight under).
 */
export function rig(scene, { float = bobber(), depth = 1.15, shots = 2 } = {}) {
  const line = new Line(), h = hook(), weights = Array.from({ length: shots }, () => shot());
  scene.add(float, line.mesh, h, ...weights);
  const R = {
    float, hook: h, line, weights, depth,
    update({ at = V3(0, 0, 0), tilt = 0, roll = 0, hookAt = null, wiggle = 0, t = 0, slack = 0 } = {}) {
      float.position.copy(at); float.rotation.set(tilt, 0, roll);
      const bottom = float.localToWorld(float.userData.bottom.clone());
      const hp = hookAt || V3(at.x, at.y - depth, at.z);
      h.position.copy(hp); h.userData.wiggle(t, 1 + wiggle);
      const pts = [bottom];
      const mid = bottom.clone().lerp(hp, 0.5); mid.x += slack * 0.15; pts.push(mid);
      pts.push(hp.clone().add(V3(0, 0.002, 0)));
      line.set(pts, 30);
      weights.forEach((w, i) => w.position.copy(bottom.clone().lerp(hp, 0.72 + i * 0.07)));
    },
  };
  R.update();
  return R;
}
