// Field Guide 3D renderer: golden-hour film look (soft tone curve, warm grade, gentle bloom, depth of field, vignette),
// and the two-medium world: every material is patched so the stretch of a view ray that runs UNDER the water gets
// teal water fog + red absorption, and the stretch in AIR gets a light warm haze. That one rule makes the split
// waterline shot (camera lens exactly at y = 0) work with a single scene and a single camera.
//   const E = makeEngine(canvas)   ·   medium(scene)   ·   E.render(scene, camera, { focus, aperture, maxblur, bloom, ... })
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const W = 1080, H = 1920;
/** render quality from the URL: ?res=0.6 renders 3D at 60% size (upscaled), ?aa=0 turns MSAA off, ?shadow=1024 */
const Q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
export const RES = +(Q.get('res') || 1), AA = +(Q.get('aa') ?? 4), SHADOW = +(Q.get('shadow') || 4096);

// The shared look of both media. Shots may change these per frame (murkier water, thicker haze) and every patched
// material follows, because they all point at these same uniform objects.
export const MEDIUM = {
  uWaterY: { value: 0 },
  uWaterCol: { value: new THREE.Color('#2A6C66') },     // teal near the surface
  uDeepCol: { value: new THREE.Color('#163C3D') },      // what the water fades to with depth
  uWaterDen: { value: 0.1 },                           // fog per metre of water
  uAbsorb: { value: new THREE.Vector3(0.16, 0.05, 0.05) }, // red goes first under water
  uAirCol: { value: new THREE.Color('#D9C9A2') },       // warm late-afternoon haze
  uAirDen: { value: 0.006 },
  uTime: { value: 0 },
};

const VERT_DECL = 'varying vec3 vMedW;\n';
const VERT_CODE = `
  { vec4 mw = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    mw = batchingMatrix * mw;
  #endif
  #ifdef USE_INSTANCING
    mw = instanceMatrix * mw;
  #endif
    vMedW = (modelMatrix * mw).xyz; }
`;
const FRAG_DECL = `varying vec3 vMedW;
uniform float uWaterY, uWaterDen, uAirDen; uniform vec3 uWaterCol, uDeepCol, uAirCol, uAbsorb;
vec3 mediumFog(vec3 col, vec3 P) {
  vec3 C = cameraPosition; float len = distance(C, P);
  float lo = min(C.y, P.y), hi = max(C.y, P.y);
  float f = hi - lo < 1e-4 ? (lo < uWaterY ? 1.0 : 0.0) : clamp((uWaterY - lo) / (hi - lo), 0.0, 1.0);
  float dw = len * f, da = len * (1.0 - f);
  float depth = clamp((uWaterY - min(P.y, uWaterY)) / 4.0, 0.0, 1.0);
  vec3 wc = mix(uWaterCol, uDeepCol, depth);
  vec3 wcol = col * exp(-uAbsorb * dw);
  float kw = 1.0 - exp(-dw * uWaterDen), ka = 1.0 - exp(-da * uAirDen);
  if (P.y < uWaterY) { col = mix(wcol, wc, kw); col = mix(col, uAirCol, ka); }
  else { col = mix(col, uAirCol, ka); col = mix(col * exp(-uAbsorb * dw), wc, kw); }
  return col;
}
`;

/** patch one material so it lives in the two-medium world (idempotent). Opt out with material.userData.noMedium */
export function mediumMaterial(m) {
  if (!m || m.userData.medium || m.userData.noMedium || m.isShaderMaterial) return m;
  m.userData.medium = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, MEDIUM);
    sh.vertexShader = VERT_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_CODE);
    sh.fragmentShader = FRAG_DECL + sh.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mediumFog(gl_FragColor.rgb, vMedW);\n#include <dithering_fragment>');
  };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => '';
  m.customProgramCacheKey = () => key() + '|medium';
  m.needsUpdate = true;
  return m;
}
/** patch every material in a scene (call after building a set, and again after adding things) */
export function medium(root) {
  root.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(mediumMaterial); });
  return root;
}
/** the same fog, for hand-written ShaderMaterials: put MEDIUM_GLSL in the fragment shader and call mediumFog(col, worldPos) */
export const MEDIUM_GLSL = FRAG_DECL.replace('varying vec3 vMedW;\n', '');

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.3 }, uGrain: { value: 0.02 }, uTime: { value: 0 }, uWarm: { value: 0.04 }, uSat: { value: 1.0 }, uLift: { value: 0.02 }, uSoft: { value: 0.1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uGrain, uTime, uWarm, uSat, uLift, uSoft; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; d.x *= 0.5625;
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(c.rgb, vec3(l), uSoft * smoothstep(0.55, 1.0, l));          // highlights roll off toward neutral, like film
      c.rgb = uLift + c.rgb * (1.0 - uLift);                                     // lifted blacks: the soft, matte look
      c.rgb *= 1.0 - uVig * smoothstep(0.25, 0.8, length(d) * 1.4);
      c.r += uWarm * 0.5; c.b -= uWarm * 0.5; l = dot(c.rgb, vec3(0.299, 0.587, 0.114)); c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb += (h(vUv * 1000.0) - 0.5) * uGrain; gl_FragColor = c; }`,
};

export function makeEngine(canvas, { w = W, h = H, samples = 4 } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false); renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer), envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, rt); composer.setSize(w, h);
  const rp = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera()); composer.addPass(rp);
  const bokeh = new BokehPass(rp.scene, rp.camera, { focus: 3, aperture: 0.002, maxblur: 0.008 }); composer.addPass(bokeh);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.35, 0.6, 0.85); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE); composer.addPass(grade);
  return {
    renderer, envMap, composer, w, h,
    /** look = { focus (m), aperture (0 = all sharp), maxblur, bloom, bloomThreshold, exposure, vignette, grain, warm, sat, lift, t } */
    render(scene, camera, look = {}) {
      MEDIUM.uTime.value = look.t ?? 0;
      scene.userData.beforeRender?.(renderer, camera, look);
      rp.scene = scene; rp.camera = camera; bokeh.scene = scene; bokeh.camera = camera;
      bokeh.enabled = (look.aperture ?? 0.0015) > 0;
      bokeh.uniforms.focus.value = look.focus ?? 3; bokeh.uniforms.aperture.value = look.aperture ?? 0.0015; bokeh.uniforms.maxblur.value = look.maxblur ?? 0.008;
      bloom.strength = look.bloom ?? 0.25; bloom.threshold = look.bloomThreshold ?? 0.8; bloom.radius = 0.55;
      renderer.toneMappingExposure = look.exposure ?? 1.0;
      const g = grade.uniforms;
      g.uVig.value = look.vignette ?? 0.32; g.uGrain.value = look.grain ?? 0.018; g.uSat.value = look.sat ?? 1.1; g.uWarm.value = look.warm ?? 0.05;
      g.uLift.value = look.lift ?? 0.015; g.uSoft.value = look.soft ?? 0.06; g.uTime.value = look.t ?? 0;
      composer.render();
    },
  };
}
export function camera(fov = 50) { return new THREE.PerspectiveCamera(fov, W / H, 0.03, 900); }
