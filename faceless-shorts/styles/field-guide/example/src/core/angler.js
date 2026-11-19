// The angler: a chunky, faceless low-poly figure (blocks and capsules, flat colours) with a straw hat and a rod.
// Faceless on purpose: the story is the water, not the person. Origin = between the feet, facing +z.
//   const a = angler({ shirt, vest, pants, hat })   a.pose({ t, crouch, lift, reel, walk, stomp, turn })
//   a.rodTip() = world position of the rod tip (to hang the line from)
import * as THREE from 'three';
import { mediumMaterial } from './engine.js';
import { rod as makeRod } from './tackle.js';

const mat = (color, o = {}) => mediumMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o }));
function part(parent, geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; }
const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

export function angler({ skin = '#6B4A35', shirt = '#C2452F', vest = '#3C4A30', pants = '#262833', shoes = '#5A3527', hat = '#B89C66', band = '#6E5638' } = {}) {
  const root = new THREE.Group(), hips = joint(root, 0, 0.95, 0), chest = joint(hips, 0, 0.02, 0);
  const S = mat(skin), SH = mat(shirt), VE = mat(vest), PA = mat(pants), SO = mat(shoes), HA = mat(hat), BA = mat(band);
  part(chest, new THREE.BoxGeometry(0.42, 0.56, 0.26), VE, 0, 0.3, 0);
  part(chest, new THREE.BoxGeometry(0.44, 0.1, 0.27), SH, 0, 0.04, 0);
  part(chest, new THREE.BoxGeometry(0.14, 0.12, 0.05), SH, 0, 0.5, 0.12);
  const neck = joint(chest, 0, 0.6, 0);
  const head = joint(neck, 0, 0.0, 0);
  part(head, new THREE.BoxGeometry(0.22, 0.27, 0.24), S, 0, 0.16, 0.01);
  part(head, new THREE.BoxGeometry(0.06, 0.07, 0.05), S, 0, 0.13, 0.15);
  part(head, new THREE.CylinderGeometry(0.27, 0.29, 0.025, 20), HA, 0, 0.3, 0);
  part(head, new THREE.CylinderGeometry(0.14, 0.16, 0.14, 16), HA, 0, 0.38, 0);
  part(head, new THREE.CylinderGeometry(0.162, 0.162, 0.035, 16), BA, 0, 0.33, 0);
  const arm = (s) => {
    const sh = joint(chest, s * 0.27, 0.5, 0); part(sh, new THREE.CapsuleGeometry(0.07, 0.24, 4, 10), SH, 0, -0.15, 0);
    const el = joint(sh, 0, -0.32, 0); part(el, new THREE.CapsuleGeometry(0.065, 0.22, 4, 10), SH, 0, -0.14, 0);
    const hand = joint(el, 0, -0.32, 0); part(hand, new THREE.SphereGeometry(0.07, 12, 8), S);
    return { sh, el, hand };
  };
  const L = arm(1), R = arm(-1);
  const leg = (s) => {
    const hp = joint(hips, s * 0.12, 0, 0); part(hp, new THREE.BoxGeometry(0.17, 0.48, 0.18), PA, 0, -0.24, 0);
    const kn = joint(hp, 0, -0.47, 0); part(kn, new THREE.BoxGeometry(0.16, 0.46, 0.17), PA, 0, -0.23, 0);
    const ft = joint(kn, 0, -0.46, 0); part(ft, new THREE.BoxGeometry(0.2, 0.1, 0.34), SO, 0, -0.03, 0.06);
    return { hp, kn, ft };
  };
  const LL = leg(1), RL = leg(-1);
  const rd = makeRod(); R.hand.add(rd); rd.rotation.set(Math.PI / 2 - 0.5, 0, 0);
  const A = {
    group: root, rod: rd, head, parts: { L, R, LL, RL, chest, hips },
    at(x, y, z, yaw = 0) { root.position.set(x, y, z); root.rotation.y = yaw; return A; },
    /** crouch 0..1 · lift 0..1 (rod up fast = setting the hook) · reel 0..1 (left hand winds) · walk 0..1 · stomp (0..1 heavy step) */
    pose({ t = 0, crouch = 0, lift = 0, reel = 0, walk = 0, stomp = 0, look = 0 } = {}) {
      const c = crouch;
      hips.position.y = 0.95 - c * 0.38; chest.rotation.x = c * 0.45 + lift * -0.15;
      LL.hp.rotation.x = -c * 1.25; LL.kn.rotation.x = c * 2.1; LL.ft.rotation.x = -c * 0.85;
      RL.hp.rotation.x = -c * 0.9; RL.kn.rotation.x = c * 1.7; RL.ft.rotation.x = -c * 0.8;
      if (walk > 0) { const s = Math.sin(t * 5.5) * 0.45 * walk; LL.hp.rotation.x += s; RL.hp.rotation.x -= s; LL.kn.rotation.x += Math.max(0, -s) * 0.9; RL.kn.rotation.x += Math.max(0, s) * 0.9; hips.position.y += Math.abs(Math.cos(t * 5.5)) * 0.03 * walk; }
      if (stomp > 0) { const k = Math.sin(Math.min(1, stomp) * Math.PI); LL.hp.rotation.x -= k * 0.8; LL.kn.rotation.x += k * 1.0; }
      // right hand holds the rod out front, left hand on the reel (or winding it)
      const up = lift;
      R.sh.rotation.set(-0.75 - up * 1.1, 0, 0.12); R.el.rotation.set(-0.7 + up * 0.25, 0, 0);
      rd.rotation.set(Math.PI / 2 - 0.55 - up * 0.2, 0, 0);
      const w = reel * t * 9;
      L.sh.rotation.set(-0.6 - up * 0.9 + Math.sin(w) * 0.12 * reel, 0, -0.35); L.el.rotation.set(-1.25 + Math.cos(w) * 0.2 * reel, 0, 0);
      head.rotation.set(0.25 + c * 0.1 - up * 0.2, look, 0);
      return A;
    },
    rodTip() { root.updateMatrixWorld(true); return rd.localToWorld(rd.userData.tip.clone()); },
  };
  A.pose();
  return A;
}
