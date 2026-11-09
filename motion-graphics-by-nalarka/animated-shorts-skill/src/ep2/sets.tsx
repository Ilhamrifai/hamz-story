// Episode 2 sets: dazzle-painted warships (1917-1919), the sea at golden hour, under the sea, inside a U-boat,
// a chart table, a park and the 1919 test room. Everything here is drawn in code; nothing is copied from any video.
import React, { useMemo } from "react";
import * as THREE from "three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { Box, Cyl, Ground, Window, Sign } from "../engine/kit";
import { painted, planks, rng, sky, shade, wallpaper } from "../engine/tex";
import { LAYER_FX, type Look, type V3 } from "../engine/Stage";

const useT = () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); return f / fps; };

// ---------- looks ----------
export const seaLook = (): Look => ({
  sky: sky("#4f5fc4", "#d78fc4", "#ffcfa6", "#fff1e6"),
  fog: "#e9b7c9", fogNear: 70, fogFar: 330,
  sun: { pos: [-40, 26, 30], color: "#ffd0a0", intensity: 3.1, shadow: 34 },
  hemi: { sky: "#b9b0ff", ground: "#5a3a7e", intensity: 1.0 },
  ambient: 0.12, exposure: 1.08, aperture: 0.35, warm: "#ffb070", cool: "#5a3fc8", vignette: 0.55, saturation: 1.2, ink: 0.85,
});
export const underLook = (): Look => ({
  fog: "#1d73b5", fogNear: 3, fogFar: 46,
  sun: { pos: [6, 40, 8], color: "#d6f6ff", intensity: 2.2, shadow: 26 },
  hemi: { sky: "#a6e6ff", ground: "#203c7a", intensity: 1.1 },
  ambient: 0.16, exposure: 1.12, aperture: 0.42, warm: "#9fe6ff", cool: "#2a3fd0", vignette: 0.7, saturation: 1.15, ink: 0.7,
});
export const subLook = (): Look => ({
  fog: "#1d0f0e", fogNear: 7, fogFar: 26,
  sun: { pos: [2, 9, 5], color: "#ffb47a", intensity: 1.3, shadow: 9 },
  hemi: { sky: "#ff9a6a", ground: "#2e1838", intensity: 0.8 },
  ambient: 0.14, exposure: 1.45, aperture: 0.55, warm: "#ff9040", cool: "#5a2a8a", vignette: 0.8, saturation: 1.2,
});
export const parkLook = (): Look => ({
  sky: sky("#2f6fd6", "#6fa6f0", "#d6e8ff", "#ffffff"),
  fog: "#bcd2f4", fogNear: 35, fogFar: 160,
  sun: { pos: [16, 15, 12], color: "#ffd8a8", intensity: 3.3, shadow: 22 },
  hemi: { sky: "#a8c8ff", ground: "#6a4a8a", intensity: 1.05 },
  ambient: 0.1, exposure: 1.05, aperture: 0.45, warm: "#ffb070", cool: "#5a3fc8", vignette: 0.45, saturation: 1.25,
});
export const labLook = (): Look => ({
  fog: "#2a1810", fogNear: 12, fogFar: 40,
  sun: { pos: [4, 11, 7], color: "#ffd9a8", intensity: 1.9, shadow: 10 },
  hemi: { sky: "#ffd2a0", ground: "#3a2a4a", intensity: 0.85 },
  ambient: 0.14, exposure: 1.35, aperture: 0.5, warm: "#ffa850", cool: "#5a3a9a", vignette: 0.7, saturation: 1.15,
});

// ---------- painted textures ----------
const tcache = new Map<string, THREE.Texture>();
const canvasTex = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, repeat: [number, number] = [1, 1]) => {
  const k = key + repeat.join("x");
  const hit = tcache.get(k);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  let seed = 7;
  for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  draw(c.getContext("2d")!, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  tcache.set(k, t);
  return t;
};

/** First World War dazzle: hard wedges in black, white and blue grey crossing at sharp angles, a little brush grain. */
export const dazzle = (seed = 1, repeat: [number, number] = [1, 1]) =>
  canvasTex("dazzle" + seed, 1024, 1024, (g, r) => {
    g.fillStyle = "#c9ced6"; g.fillRect(0, 0, 1024, 1024);
    const inks = ["#1d2129", "#f4f1ea", "#4f6f93", "#1d2129", "#8f9aa8", "#f4f1ea"];
    for (let i = 0; i < 16; i++) {
      g.fillStyle = inks[(i + seed) % inks.length];
      const x0 = r() * 1200 - 100, slope = 0.5 + r() * 1.3, w = 50 + r() * 140, dir = i % 2 ? 1 : -1;
      g.beginPath(); g.moveTo(x0, -40); g.lineTo(x0 + w, -40); g.lineTo(x0 + w + dir * slope * 1100, 1064); g.lineTo(x0 + dir * slope * 1100, 1064); g.closePath(); g.fill();
    }
    for (let i = 0; i < 2500; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.06)" : "rgba(255,245,230,0.07)"; g.fillRect(r() * 1024, r() * 1024, 2, 2); }
  }, repeat);

const seaTex = (repeat: [number, number]) =>
  canvasTex("sea", 1024, 1024, (g, r) => {
    const grd = g.createLinearGradient(0, 0, 1024, 1024); grd.addColorStop(0, "#2f7fd0"); grd.addColorStop(1, "#3a8fd9");
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 1024);
    g.lineCap = "round";
    for (let i = 0; i < 520; i++) {
      g.strokeStyle = r() < 0.6 ? "rgba(220,245,255,0.55)" : "rgba(20,60,140,0.35)"; g.lineWidth = 3 + r() * 5;
      const x = r() * 1024, y = r() * 1024, w = 18 + r() * 60;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 7, x + w, y); g.stroke();
    }
  }, repeat);

const sandTex = (repeat: [number, number]) =>
  canvasTex("seabed", 1024, 1024, (g, r) => {
    g.fillStyle = "#d9c38a"; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 1600; i++) { g.fillStyle = r() < 0.5 ? "rgba(150,120,70,0.18)" : "rgba(255,245,210,0.2)"; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 4 + r() * 22, 2 + r() * 6, r() * 3, 0, 7); g.fill(); }
    g.strokeStyle = "rgba(160,130,80,0.35)"; g.lineWidth = 4;
    for (let y = 30; y < 1024; y += 60) { g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 1024; x += 64) g.quadraticCurveTo(x + 32, y + (r() - 0.5) * 18, x + 64, y); g.stroke(); }
  }, repeat);

const chartTex = () =>
  canvasTex("chart", 1024, 768, (g, r) => {
    g.fillStyle = "#e9dcb8"; g.fillRect(0, 0, 1024, 768);
    g.fillStyle = "#9cc3d6"; g.fillRect(40, 40, 944, 688);
    g.strokeStyle = "rgba(40,60,90,0.35)"; g.lineWidth = 2;
    for (let x = 40; x <= 984; x += 59) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x, 728); g.stroke(); }
    for (let y = 40; y <= 728; y += 57) { g.beginPath(); g.moveTo(40, y); g.lineTo(984, y); g.stroke(); }
    g.fillStyle = "#c9b27a"; g.strokeStyle = "#5a4a2a"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(40, 40); g.lineTo(320, 40); g.bezierCurveTo(300, 120, 200, 140, 180, 230); g.bezierCurveTo(150, 330, 70, 360, 40, 420); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(984, 728); g.lineTo(760, 728); g.bezierCurveTo(800, 640, 900, 650, 930, 560); g.bezierCurveTo(950, 500, 984, 480, 984, 450); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = "#7a2a2a"; g.lineWidth = 3; g.beginPath(); g.arc(840, 150, 70, 0, 7); g.stroke();
    for (let a = 0; a < 16; a++) { const k = (a / 16) * Math.PI * 2; g.beginPath(); g.moveTo(840 + Math.cos(k) * 58, 150 + Math.sin(k) * 58); g.lineTo(840 + Math.cos(k) * 70, 150 + Math.sin(k) * 70); g.stroke(); }
    for (let i = 0; i < 1800; i++) { g.fillStyle = r() < 0.5 ? "rgba(90,70,40,0.07)" : "rgba(255,255,240,0.08)"; g.fillRect(r() * 1024, r() * 768, 2, 2); }
  });

const grassTex = (repeat: [number, number]) =>
  canvasTex("grass", 1024, 1024, (g, r) => {
    g.fillStyle = "#6fb04f"; g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 2600; i++) { g.strokeStyle = r() < 0.5 ? "rgba(40,90,30,0.35)" : "rgba(190,230,120,0.35)"; g.lineWidth = 2 + r() * 2; const x = r() * 1024, y = r() * 1024; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y - 10 - r() * 12); g.stroke(); }
  }, repeat);

// ---------- the sea ----------
export const Sea: React.FC<{ y?: number; drift?: number }> = ({ y = 0, drift = 0.6 }) => {
  const t = useT();
  const map = seaTex([60, 60]);
  map.offset.set(t * 0.004 * drift, t * 0.006 * drift);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow>
      <planeGeometry args={[900, 900]} />
      <meshStandardMaterial map={map} roughness={0.55} metalness={0} />
    </mesh>
  );
};

// ---------- the dazzle ship ----------
/** Top-down outline, bow toward +x: a sharp bow, straight sides and a rounded stern, so the hull reads as a ship. */
const hullShape = (L: number, B: number) => {
  const s = new THREE.Shape();
  s.moveTo(-L / 2 + B * 0.4, -B / 2);
  s.lineTo(L * 0.22, -B / 2);
  s.quadraticCurveTo(L * 0.42, -B * 0.42, L / 2, 0);
  s.quadraticCurveTo(L * 0.42, B * 0.42, L * 0.22, B / 2);
  s.lineTo(-L / 2 + B * 0.4, B / 2);
  s.quadraticCurveTo(-L / 2, B / 2, -L / 2, 0);
  s.quadraticCurveTo(-L / 2, -B / 2, -L / 2 + B * 0.4, -B / 2);
  return s;
};

const extruded = (shape: THREE.Shape, h: number, bevel = 0.12) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 24 });
  g.rotateX(-Math.PI / 2);
  return g;
};

export type ShipProps = { pos?: V3; rotY?: number; scale?: number; plain?: boolean; seed?: number; wake?: number; smoke?: boolean; roll?: number };

export const DazzleShip: React.FC<ShipProps> = ({ pos = [0, 0, 0], rotY = 0, scale = 1, plain = false, seed = 1, wake = 0.6, smoke = true, roll = 1 }) => {
  const t = useT();
  const L = 26, B = 4.4, H = 3.1;
  const geo = useMemo(() => ({ hull: extruded(hullShape(L, B), H, 0.18), band: extruded(hullShape(L * 1.004, B * 1.02), 0.55, 0.05), deck: extruded(hullShape(L * 0.985, B * 0.94), 0.12, 0) }), []);
  // The body paint: dazzle maps by world metres along the side walls, about 7 m per tile.
  const skin = plain ? undefined : dazzle(seed, [1 / 7, 1 / 3.5]);
  const grey = "#8b95a3";
  const paint = (extra?: string) => (plain ? { color: extra ?? grey } : { map: dazzle(seed + 3, [1, 1]) });
  const bob = Math.sin(t * 1.1 + seed) * 0.06 * roll, rollZ = Math.sin(t * 0.8 + seed) * 0.012 * roll;
  return (
    <group position={[pos[0], pos[1] + bob, pos[2]]} rotation={[rollZ, rotY, 0]} scale={scale}>
      <mesh geometry={geo.hull} position={[0, -1.2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={plain ? grey : "#ffffff"} map={skin} roughness={0.85} />
      </mesh>
      <mesh geometry={geo.band} position={[0, -1.35, 0]} castShadow receiveShadow><meshStandardMaterial color="#a8342c" roughness={0.9} /></mesh>
      <mesh geometry={geo.deck} position={[0, H - 1.2 + 0.18, 0]} receiveShadow><meshStandardMaterial map={planks("#b8946a", [3, 1])} roughness={1} /></mesh>
      {/* superstructure: a two-deck block with the bridge on top */}
      <group position={[2.2, H - 1.0, 0]}>
        <Box size={[6.2, 2.2, 3.2]} pos={[0, 1.1, 0]} {...paint()} />
        <Box size={[3.6, 1.6, 2.8]} pos={[0.8, 3.0, 0]} {...paint()} />
        <Box size={[3.7, 0.5, 2.82]} pos={[0.8, 3.25, 0]} color="#22303e" />
        <Box size={[4.2, 0.16, 3.4]} pos={[0.8, 3.9, 0]} color="#e9e4d8" />
        {[-2.2, -0.8, 0.6].map((x) => <Window key={x} w={0.7} h={0.6} pos={[x, 1.2, 1.61]} lit={false} panes={[1, 1]} frame="#e9e4d8" />)}
      </group>
      {/* two raked funnels with black caps */}
      {[-2.2, -5.4].map((x, i) => (
        <group key={x} position={[x, H - 1.0, 0]} rotation={[0, 0, 0.08]}>
          <Cyl r={0.75} h={4.2} pos={[0, 2.1, 0]} {...paint(i ? "#7f8996" : grey)} />
          <Cyl r={0.78} h={0.6} pos={[0, 4.4, 0]} color="#1e2228" />
        </group>
      ))}
      {smoke ? <Smoke pos={[-2.2, H + 4.2, 0]} t={t} seed={seed} /> : null}
      {/* masts and a yard */}
      <Cyl r={0.12} h={9} pos={[5.2, H + 3.2, 0]} color="#3a3f48" />
      <Box size={[0.12, 0.12, 3.4]} pos={[5.2, H + 6.4, 0]} color="#3a3f48" />
      <Cyl r={0.1} h={6.5} pos={[-8.6, H + 2.2, 0]} color="#3a3f48" />
      {/* gun turrets fore and aft */}
      {[[8.6, 1], [-10.2, -1]].map(([x, dir]) => (
        <group key={x} position={[x, H - 1.0, 0]}>
          <Cyl r={1.1} h={0.9} pos={[0, 0.45, 0]} {...paint()} />
          {[-0.32, 0.32].map((z) => <Box key={z} size={[3.2, 0.24, 0.24]} pos={[dir * 1.8, 0.6, z]} color="#2c3138" />)}
        </group>
      ))}
      {/* rails along the deck edge */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box size={[L * 0.72, 0.06, 0.06]} pos={[-0.4, H - 1.0 + 0.95, side * (B / 2 - 0.15)]} color="#f0ece2" shadow={false} />
          {Array.from({ length: 13 }).map((_, i) => <Box key={i} size={[0.06, 0.95, 0.06]} pos={[-9.6 + i * 1.55, H - 1.0 + 0.48, side * (B / 2 - 0.15)]} color="#f0ece2" shadow={false} />)}
        </group>
      ))}
      {/* portholes */}
      {[-1, 1].map((side) => Array.from({ length: 9 }).map((_, i) => (
        <mesh key={side + "p" + i} position={[-9 + i * 2.1, 0.95, side * (B / 2 + 0.17)]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 16]} /><meshStandardMaterial color="#1f2730" />
        </mesh>
      )))}
      {/* lifeboats */}
      {[-1, 1].map((side) => <Box key={"lb" + side} size={[2.6, 0.55, 0.9]} pos={[-1.2, H + 0.3, side * 1.45]} color="#f2ede2" />)}
      {wake > 0 ? <Foam L={L} B={B} t={t} amount={wake} /> : null}
    </group>
  );
};

/** White water at the bow and a fading trail behind, both on the water line, scrolling with time. */
const Foam: React.FC<{ L: number; B: number; t: number; amount: number }> = ({ L, B, t, amount }) => {
  const tex = useMemo(() => canvasTex("foam", 512, 256, (g, r) => {
    g.clearRect(0, 0, 512, 256);
    for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(255,255,255,${0.35 + r() * 0.5})`; g.beginPath(); g.ellipse(r() * 512, 128 + (r() - 0.5) * 200 * r(), 4 + r() * 16, 2 + r() * 6, 0, 0, 7); g.fill(); }
  }, [1, 1]), []);
  const trail = tex.clone(); trail.needsUpdate = true; trail.repeat.set(3, 1); trail.offset.set(t * 0.4 * amount, 0);
  return (
    <group position={[0, 0.03, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} rotation={[-Math.PI / 2, 0, s * 0.35]} position={[L * 0.47, 0, s * B * 0.42]} layers={LAYER_FX}>
          <planeGeometry args={[5 * amount + 1, 1.4]} /><meshBasicMaterial map={tex} transparent depthWrite={false} opacity={0.9} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-L / 2 - 14 * amount, 0, 0]} layers={LAYER_FX}>
        <planeGeometry args={[30 * amount + 2, B * 1.4]} /><meshBasicMaterial map={trail} transparent depthWrite={false} opacity={0.75} />
      </mesh>
    </group>
  );
};

/** Soft grey puffs that rise and grow from a funnel. */
const Smoke: React.FC<{ pos: V3; t: number; seed: number }> = ({ pos, t, seed }) => (
  <group position={pos}>
    {Array.from({ length: 7 }).map((_, i) => {
      const k = ((t * 0.35 + i / 7 + seed * 0.13) % 1);
      return (
        <mesh key={i} position={[-k * 7, k * 5, 0]} layers={LAYER_FX}>
          <sphereGeometry args={[0.6 + k * 1.8, 14, 10]} />
          <meshBasicMaterial color="#d9d4dc" transparent opacity={0.55 * (1 - k)} depthWrite={false} />
        </mesh>
      );
    })}
  </group>
);

// ---------- submarine, periscope, torpedo ----------
export const Submarine: React.FC<{ pos?: V3; rotY?: number; scale?: number }> = ({ pos = [0, 0, 0], rotY = 0, scale = 1 }) => {
  const t = useT();
  const body = painted("#4a5260", [2, 1]);
  return (
    <group position={pos} rotation={[0, rotY, 0]} scale={scale}>
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <capsuleGeometry args={[1.25, 15, 10, 24]} /><meshStandardMaterial map={body} roughness={0.8} />
      </mesh>
      <Box size={[3.4, 2.0, 1.4]} pos={[1.6, 2.0, 0]} map={body} />
      <Box size={[3.6, 0.14, 1.6]} pos={[1.6, 3.05, 0]} color="#23272e" />
      <Cyl r={0.12} h={2.6} pos={[2.4, 4.2, 0]} color="#3a3f48" />
      <Box size={[0.3, 0.3, 0.55]} pos={[2.4, 5.5, 0.12]} color="#3a3f48" />
      <Box size={[0.4, 0.08, 4]} pos={[-7.6, 0, 0]} color="#2c3138" />
      <Box size={[0.4, 4, 0.08]} pos={[-7.6, 0, 0]} color="#2c3138" />
      <group position={[-9.1, 0, 0]} rotation={[t * 8, 0, 0]}>
        {[0, 1, 2].map((i) => <Box key={i} size={[0.12, 1.6, 0.35]} rot={[(i * Math.PI * 2) / 3, 0, 0]} color="#b8913e" />)}
      </group>
    </group>
  );
};

export const Periscope: React.FC<{ pos?: V3; rise?: number }> = ({ pos = [0, 0, 0], rise = 1 }) => (
  <group position={[pos[0], pos[1] - 3.4 * (1 - rise), pos[2]]}>
    <Cyl r={0.18} h={3.4} pos={[0, 1.7, 0]} color="#3d444f" />
    <Box size={[0.42, 0.46, 0.72]} pos={[0, 3.55, 0.1]} color="#3d444f" />
    <mesh position={[0, 3.55, 0.47]}><sphereGeometry args={[0.15, 16, 12]} /><meshStandardMaterial color="#a8dcf2" emissive="#6fc8f0" emissiveIntensity={0.6} /></mesh>
    <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} layers={LAYER_FX}>
      <ringGeometry args={[0.25, 1.1 * rise, 24]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.55} depthWrite={false} />
    </mesh>
  </group>
);

export const Torpedo: React.FC<{ pos?: V3; rotY?: number; trail?: boolean; scale?: number }> = ({ pos = [0, 0, 0], rotY = 0, trail = true, scale = 1 }) => {
  const t = useT();
  return (
    <group position={pos} rotation={[0, rotY, 0]} scale={scale}>
      <Cyl r={0.28} h={5.2} pos={[0, 0, 0]} rot={[0, 0, Math.PI / 2]} color="#6b7a5a" />
      <mesh position={[2.6, 0, 0]} scale={[1.7, 1, 1]}><sphereGeometry args={[0.28, 20, 14]} /><meshStandardMaterial color="#c9a24a" roughness={0.5} metalness={0.2} /></mesh>
      <Cyl r={0.3} h={0.16} pos={[1.7, 0, 0]} rot={[0, 0, Math.PI / 2]} color="#c9a24a" />
      <Cyl r={0.04} r2={0.28} h={0.8} pos={[-3.0, 0, 0]} rot={[0, 0, Math.PI / 2]} color="#6b7a5a" />
      <Box size={[0.6, 1.0, 0.05]} pos={[-3.1, 0, 0]} color="#3a3f48" />
      <Box size={[0.6, 0.05, 1.0]} pos={[-3.1, 0, 0]} color="#3a3f48" />
      <group position={[-3.55, 0, 0]} rotation={[t * 25, 0, 0]}>
        {[0, 1, 2, 3].map((i) => <Box key={i} size={[0.06, 0.7, 0.16]} rot={[(i * Math.PI) / 2, 0, 0]} color="#b8913e" />)}
      </group>
      {trail ? <Bubbles from={[-3.8, 0, 0]} t={t} /> : null}
    </group>
  );
};

/** A stream of rising bubbles left behind a moving body. */
const Bubbles: React.FC<{ from: V3; t: number; count?: number }> = ({ from, t, count = 26 }) => (
  <group position={from}>
    {Array.from({ length: count }).map((_, i) => {
      const k = ((t * 1.6 + i / count) % 1);
      return (
        <mesh key={i} position={[-k * 9, k * 1.4 + Math.sin(i * 1.7) * 0.25, Math.cos(i * 2.3) * 0.3]} layers={LAYER_FX}>
          <sphereGeometry args={[0.08 + (i % 4) * 0.04, 10, 8]} /><meshBasicMaterial color="#e6f8ff" transparent opacity={0.7 * (1 - k)} depthWrite={false} />
        </mesh>
      );
    })}
  </group>
);

// ---------- open sea ----------
export const OpenSea: React.FC<{ children?: React.ReactNode; islands?: boolean }> = ({ children, islands = true }) => (
  <group>
    <Sea />
    {islands ? [[-160, -220, 40], [210, -260, 55], [-300, 120, 70]].map(([x, z, w], i) => (
      <group key={i} position={[x, 0, z]}>
        <mesh scale={[w, 9 + i * 3, w * 0.7]} castShadow><sphereGeometry args={[1, 24, 12]} /><meshStandardMaterial color="#6fa65a" /></mesh>
        <mesh scale={[w * 1.12, 1.4, w * 0.8]}><sphereGeometry args={[1, 24, 12]} /><meshStandardMaterial color="#e8d6a0" /></mesh>
      </group>
    )) : null}
    {children}
  </group>
);

// ---------- under the sea ----------
export const UnderSea: React.FC<{ children?: React.ReactNode; surface?: number }> = ({ children, surface = 16 }) => {
  const t = useT();
  const r = rng(91);
  const rocks = useMemo(() => Array.from({ length: 26 }).map(() => [(r() - 0.5) * 70, (r() - 0.5) * 70, 0.6 + r() * 2.2, r()] as const), []);
  const corals = useMemo(() => Array.from({ length: 30 }).map(() => [(r() - 0.5) * 60, (r() - 0.5) * 60, 0.4 + r() * 0.8, Math.floor(r() * 5)] as const), []);
  const weeds = useMemo(() => Array.from({ length: 70 }).map(() => [(r() - 0.5) * 60, (r() - 0.5) * 60, 1.5 + r() * 3.5, r() * 6] as const), []);
  const surf = seaTex([30, 30]); surf.offset.set(t * 0.01, t * 0.008);
  const coralC = ["#f08a7a", "#f2b632", "#b07fd9", "#ff9f68", "#e86a9a"];
  return (
    <group>
      <Ground map={sandTex([14, 14])} size={240} />
      {rocks.map(([x, z, s, k], i) => (Math.abs(x) < 4 && Math.abs(z) < 4) ? null : (
        <mesh key={"r" + i} position={[x, s * 0.25, z]} scale={[s * 1.3, s * 0.7, s]} castShadow receiveShadow><dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={k < 0.5 ? "#8e8a8a" : "#a69f98"} roughness={1} /></mesh>
      ))}
      {corals.map(([x, z, s, c], i) => (
        <group key={"c" + i} position={[x, 0, z]}>
          {[0, 1, 2].map((k) => <mesh key={k} position={[(k - 1) * s * 0.6, s * (0.5 + k * 0.4), (k % 2) * s * 0.4]} castShadow><sphereGeometry args={[s * 0.55, 14, 10]} /><meshStandardMaterial color={coralC[c]} roughness={0.9} /></mesh>)}
        </group>
      ))}
      {weeds.map(([x, z, h, ph], i) => (
        <mesh key={"w" + i} position={[x, h / 2, z]} rotation={[Math.sin(t * 1.4 + ph) * 0.12, 0, Math.cos(t * 1.1 + ph) * 0.12]} castShadow>
          <coneGeometry args={[0.18, h, 6]} /><meshStandardMaterial color={i % 2 ? "#3f9a5a" : "#5ab56a"} />
        </mesh>
      ))}
      <Fish center={[6, 5, -4]} t={t} count={14} radius={7} color="#f2b632" />
      <Fish center={[-8, 9, -10]} t={t * 0.8} count={10} radius={5} color="#ff8a4c" />
      {/* light falling through the surface */}
      {Array.from({ length: 12 }).map((_, i) => (
        <mesh key={"l" + i} position={[-24 + i * 4.4, surface * 0.5, -6 - (i % 3) * 7]} rotation={[0, (i % 2) * 0.6, 0.22]} layers={LAYER_FX}>
          <planeGeometry args={[1.6 + (i % 3), surface * 1.4]} />
          <meshBasicMaterial color="#e9fbff" transparent opacity={0.07 + 0.04 * Math.sin(t * 1.3 + i)} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} fog={false} />
        </mesh>
      ))}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, surface, 0]} layers={LAYER_FX}>
        <planeGeometry args={[400, 400]} /><meshBasicMaterial map={surf} color="#bfeaff" side={THREE.DoubleSide} transparent opacity={0.85} fog={false} />
      </mesh>
      {children}
    </group>
  );
};

const Fish: React.FC<{ center: V3; t: number; count: number; radius: number; color: string }> = ({ center, t, count, radius, color }) => (
  <group position={center}>
    {Array.from({ length: count }).map((_, i) => {
      const a = t * 0.45 + (i / count) * Math.PI * 2, rr = radius * (0.7 + (i % 3) * 0.15), y = Math.sin(a * 2 + i) * 0.6;
      return (
        <group key={i} position={[Math.cos(a) * rr, y, Math.sin(a) * rr]} rotation={[0, -a, 0]}>
          <mesh scale={[0.25, 0.3, 0.6]} castShadow><sphereGeometry args={[1, 12, 10]} /><meshStandardMaterial color={color} /></mesh>
          <mesh position={[0, 0, -0.62]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.24, 0.35, 4]} /><meshStandardMaterial color={shade(color, 0.85)} /></mesh>
        </group>
      );
    })}
  </group>
);

// ---------- inside the U-boat ----------
export const SubRoom: React.FC<{ children?: React.ReactNode; alarm?: boolean }> = ({ children, alarm }) => {
  const t = useT();
  const wall = painted("#46625c", [3, 2]);
  const dial = (key: string) => canvasTex("dial" + key, 256, 256, (g) => {
    g.fillStyle = "#f2ead6"; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
    g.strokeStyle = "#2a2018"; g.lineWidth = 10; g.stroke();
    g.lineWidth = 5; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90); g.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108); g.stroke(); }
    g.strokeStyle = "#a8342c"; g.lineWidth = 8; g.beginPath(); g.moveTo(128, 128); g.lineTo(190, 70); g.stroke();
  });
  const glow = alarm ? 0.6 + 0.4 * Math.sin(t * 6) : 1;
  return (
    <group>
      <Ground map={planks("#5a4a3a", [5, 5])} size={30} />
      <Box size={[16, 6, 0.4]} pos={[0, 3, -4]} map={wall} />
      <Box size={[0.4, 6, 12]} pos={[-7, 3, 1]} map={wall} />
      <Box size={[0.4, 6, 12]} pos={[7, 3, 1]} map={wall} />
      <Box size={[16, 0.4, 12]} pos={[0, 6, 1]} color="#33463f" />
      {/* pipes along the ceiling and walls */}
      {[[-3.6, "#a8342c"], [-3.0, "#c9a24a"], [-2.4, "#6b7a8a"]].map(([z, c], i) => <Cyl key={i} r={0.14} h={15.6} pos={[0, 5.4 - i * 0.25, z as number]} rot={[0, 0, Math.PI / 2]} color={c as string} />)}
      {[-5.5, -1.5, 3.5].map((x, i) => <Cyl key={"v" + i} r={0.12} h={5.6} pos={[x, 3, -3.65]} color={i % 2 ? "#c9a24a" : "#6b7a8a"} />)}
      {/* dials and a panel of lamps */}
      {[[-4.6, 3.2], [-3.4, 3.6], [-2.2, 3.1], [4.2, 3.4], [5.4, 3.0]].map(([x, y], i) => (
        <mesh key={"d" + i} position={[x, y, -3.78]}><circleGeometry args={[0.42, 32]} /><meshStandardMaterial map={dial(String(i))} /></mesh>
      ))}
      {Array.from({ length: 10 }).map((_, i) => (
        <mesh key={"lp" + i} position={[2.4 + (i % 5) * 0.45, 2.0 + Math.floor(i / 5) * 0.45, -3.78]}>
          <circleGeometry args={[0.13, 16]} /><meshStandardMaterial color={i % 3 ? "#5ad46a" : "#ff6a4a"} emissive={i % 3 ? "#3ad44a" : "#ff4a2a"} emissiveIntensity={1.2 * glow} />
        </mesh>
      ))}
      <Box size={[3, 1.3, 0.3]} pos={[3.3, 2.2, -3.75]} color="#2c3138" />
      {/* the periscope column through the ceiling, eyepiece and two handles */}
      <Cyl r={0.32} h={6} pos={[0, 3, 0]} color="#5b636e" />
      {/* the eyepiece hangs beside the captain's head, so his face stays clear while he looks into it */}
      <Box size={[0.4, 0.42, 0.5]} pos={[-0.55, 1.62, 0.95]} color="#3a3f48" />
      <Box size={[0.5, 0.1, 0.1]} pos={[-0.3, 1.62, 0.7]} color="#3a3f48" />
      <Box size={[0.12, 0.6, 0.12]} pos={[-0.9, 1.4, 0.95]} color="#2c3138" />
      <pointLight position={[0, 5, 2]} intensity={10 * glow} distance={12} decay={2} color={alarm ? "#ff4a3a" : "#ffb070"} />
      <pointLight position={[-4, 4, 1]} intensity={5} distance={9} decay={2} color="#ffb070" />
      {children}
    </group>
  );
};

// ---------- chart table with guessing arrows ----------
export const ChartTable: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <group>
    <Ground map={planks("#5a4a3a", [5, 5])} size={30} />
    <Box size={[16, 6, 0.4]} pos={[0, 3, -5]} map={painted("#46625c", [3, 2])} />
    <Box size={[5.6, 0.2, 3.8]} pos={[0, 1.0, 0]} color="#5a3b26" />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.11, 0]} receiveShadow><planeGeometry args={[5.2, 3.5]} /><meshStandardMaterial map={chartTex()} roughness={0.95} /></mesh>
    {[[-2.5, -1.6], [2.5, -1.6], [-2.5, 1.6], [2.5, 1.6]].map(([x, z], i) => <Box key={i} size={[0.2, 1, 0.2]} pos={[x, 0.5, z]} color="#4a3020" />)}
    <pointLight position={[0, 4, 1]} intensity={14} distance={10} decay={2} color="#ffc070" />
    {children}
  </group>
);

/** A flat painted arrow lying on the chart, growing from its tail. */
export const Arrow: React.FC<{ pos: V3; angle: number; length: number; grow: number; color: string }> = ({ pos, angle, length, grow, color }) => {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.07); s.lineTo(0.78, -0.07); s.lineTo(0.78, -0.18); s.lineTo(1, 0); s.lineTo(0.78, 0.18); s.lineTo(0.78, 0.07); s.lineTo(0, 0.07); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const k = Math.max(0.001, Math.min(1, grow));
  return (
    <mesh geometry={geo} position={pos} rotation={[0, angle, 0]} scale={[length * k, 1, length * Math.min(1, k * 2)]} castShadow>
      <meshStandardMaterial color={color} />
    </mesh>
  );
};

// ---------- a park for the ball analogy ----------
export const Park: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const r = rng(5);
  const trees = useMemo(() => Array.from({ length: 16 }).map(() => [(r() - 0.5) * 70, -14 - r() * 30, 4 + r() * 3] as const), []);
  return (
    <group>
      <Ground map={grassTex([20, 20])} size={260} />
      {trees.map(([x, z, h], i) => (
        <group key={i} position={[x, 0, z]}>
          <Cyl r={0.3} h={h} pos={[0, h / 2, 0]} color="#6a4428" />
          {[0, 1, 2].map((k) => <mesh key={k} position={[(k - 1) * 0.9, h + 0.6 + (k % 2) * 0.8, 0]} castShadow><sphereGeometry args={[1.6, 18, 12]} /><meshStandardMaterial color={k % 2 ? "#4f9a45" : "#5fae50"} /></mesh>)}
        </group>
      ))}
      <Box size={[3, 0.15, 0.8]} pos={[-6, 0.8, -6]} map={planks("#a8724a", [1, 1])} />
      {[-7.2, -4.8].map((x) => <Box key={x} size={[0.15, 0.8, 0.7]} pos={[x, 0.4, -6]} color="#3a3f48" />)}
      {children}
    </group>
  );
};

export const Ball: React.FC<{ pos: V3 }> = ({ pos }) => (
  <mesh position={pos} castShadow><sphereGeometry args={[0.22, 24, 16]} /><meshStandardMaterial map={canvasTex("ball", 256, 128, (g) => { g.fillStyle = "#e0563f"; g.fillRect(0, 0, 256, 128); g.fillStyle = "#f4f1ea"; g.fillRect(0, 52, 256, 24); g.fillRect(118, 0, 20, 128); })} /></mesh>
);

// ---------- the 1919 test room ----------
export const TestRoom: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <group>
    <Ground map={planks("#7a5233", [6, 6])} size={30} />
    <Box size={[16, 6, 0.4]} pos={[0, 3, -5]} map={wallpaper("#3f5a4a", "#486654", [4, 1])} />
    <Box size={[0.4, 6, 12]} pos={[-8, 3, 1]} map={wallpaper("#3f5a4a", "#486654", [3, 1])} />
    <Sign lines={["UJI KAMUFLASE", "1919"]} pos={[-3.8, 3.6, -4.75]} w={3.2} h={1.6} bg="#2a3a52" fg="#f3e7c4" />
    <Box size={[6, 0.2, 3.2]} pos={[1.5, 1.0, 0]} color="#5a3b26" />
    {[[-1.3, -1.4], [4.3, -1.4], [-1.3, 1.4], [4.3, 1.4]].map(([x, z], i) => <Box key={i} size={[0.2, 1, 0.2]} pos={[x, 0.5, z]} color="#4a3020" />)}
    <pointLight position={[1.5, 4.4, 1.5]} intensity={16} distance={10} decay={2} color="#ffd090" />
    {children}
  </group>
);

/** The protractor on the test table: a painted half circle with degree ticks. */
export const Protractor: React.FC<{ pos: V3 }> = ({ pos }) => (
  <mesh position={pos} rotation={[-Math.PI / 2, 0, 0]}>
    <circleGeometry args={[1.2, 48, 0, Math.PI]} />
    <meshStandardMaterial transparent map={canvasTex("protractor", 512, 256, (g) => {
      g.clearRect(0, 0, 512, 256);
      g.fillStyle = "rgba(240,236,220,0.92)"; g.beginPath(); g.arc(256, 256, 250, Math.PI, 0); g.fill();
      g.strokeStyle = "#2a2018"; g.lineWidth = 3;
      for (let i = 0; i <= 18; i++) { const a = Math.PI + (i / 18) * Math.PI; g.beginPath(); g.moveTo(256 + Math.cos(a) * 200, 256 + Math.sin(a) * 200); g.lineTo(256 + Math.cos(a) * 246, 256 + Math.sin(a) * 246); g.stroke(); }
    })} />
  </mesh>
);
