// Episode 2 shot list: one entry per voice line (episodes/ep2/timing.json). Times inside a shot are seconds from its start,
// taken from the narration's word times, so things move on the word that names them.
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import type { CamKeys, Look, V3 } from "../engine/Stage";
import { Toon } from "../engine/Toon";
import { Box, Cyl } from "../engine/kit";
import { C } from "./cast";
import {
  Arrow, Ball, ChartTable, DazzleShip, OpenSea, Park, Periscope, Protractor, SubRoom, Submarine, TestRoom, Torpedo, UnderSea,
  labLook, parkLook, seaLook, subLook, underLook,
} from "./sets";

export type Shot = { look: Look; cam: CamKeys; focus: number; Body: React.FC<{ dur: number }>; Overlay?: React.FC<{ dur: number }> };

const useT = () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); return f / fps; };
const B = (fn: (t: number) => React.ReactNode): React.FC<{ dur: number }> => () => { const t = useT(); return <>{fn(t)}</>; };
const k = (t: number, a: number, b: number, ease = Easing.out(Easing.cubic)) => interpolate(t, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: ease });
const lerp = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

const sea = seaLook(), under = underLook(), sub = subLook(), park = parkLook(), lab = labLook();
const DECK = 2.2; // top of the deck boards

/** The convoy far behind the hero ship, each with its own dazzle. */
const Convoy: React.FC = () => (
  <>
    <DazzleShip pos={[-70, 0, -90]} rotY={0.05} seed={2} smoke wake={0.4} />
    <DazzleShip pos={[60, 0, -130]} rotY={-0.04} seed={3} wake={0.4} />
    <DazzleShip pos={[-150, 0, -170]} rotY={0.08} seed={4} wake={0.3} smoke={false} />
  </>
);

/** Flags strung bow to mast to stern: from far away the whole ship reads like a market stall's cloth. */
const Bunting: React.FC = () => {
  const pts: V3[] = [[12.6, 2.6, 0], [5.2, 10.6, 0], [-8.6, 8.4, 0], [-12.6, 2.6, 0]];
  const colours = ["#e0563f", "#f2b632", "#3fa860", "#3f7fc9", "#8a5cc9", "#f4f1ea"];
  const flags: JSX.Element[] = [];
  pts.slice(1).forEach((b, s) => {
    const a = pts[s];
    for (let i = 0; i < 9; i++) {
      const u = (i + 0.5) / 9, p = lerp(a, b, u);
      flags.push(<mesh key={s + "-" + i} position={[p[0], p[1] - 0.35 - Math.sin(u * Math.PI) * 0.5, p[2]]} rotation={[0, 0, Math.PI]}><coneGeometry args={[0.32, 0.6, 3]} /><meshStandardMaterial color={colours[(s * 9 + i) % colours.length]} /></mesh>);
    }
  });
  return <group>{flags}</group>;
};

/** The view through the periscope: a round window, a crosshair and range ticks, slightly drifting. */
const PeriscopeView: React.FC<{ dur: number }> = () => {
  const t = useT();
  const dx = Math.sin(t * 0.9) * 6, dy = Math.cos(t * 1.3) * 4;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width="100%" height="100%" viewBox="0 0 1080 1920">
        <defs>
          <mask id="hole"><rect width="1080" height="1920" fill="white" /><circle cx={540 + dx} cy={900 + dy} r="470" fill="black" /></mask>
          <radialGradient id="edge" cx="50%" cy="50%" r="50%"><stop offset="78%" stopColor="rgba(0,0,0,0)" /><stop offset="100%" stopColor="rgba(0,0,0,0.75)" /></radialGradient>
        </defs>
        <circle cx={540 + dx} cy={900 + dy} r="470" fill="url(#edge)" />
        <rect width="1080" height="1920" fill="#0b0d10" mask="url(#hole)" />
        <circle cx={540 + dx} cy={900 + dy} r="470" fill="none" stroke="#1b1f24" strokeWidth="26" />
        <g stroke="rgba(20,24,28,0.85)" strokeWidth="4">
          <line x1={90 + dx} y1={900 + dy} x2={990 + dx} y2={900 + dy} />
          <line x1={540 + dx} y1={450 + dy} x2={540 + dx} y2={1350 + dy} />
          {Array.from({ length: 13 }).map((_, i) => <line key={i} x1={540 + dx - 360 + i * 60} y1={884 + dy} x2={540 + dx - 360 + i * 60} y2={916 + dy} />)}
        </g>
      </svg>
    </AbsoluteFill>
  );
};

export const SHOTS: Record<number, Shot> = {
  // "Sekutu mengecat kapal-kapalnya supaya semakin mencolok,"
  1: { look: sea, focus: 30, cam: { from: [32, 13, 34], to: [19, 5.4, 21], lookFrom: [0, 3, 0], lookTo: [1.5, 3.4, 0], fov: 42 },
    Body: B(() => <OpenSea><DazzleShip seed={1} /><Convoy /></OpenSea>) },
  // "demi lolos dari torpedo."
  2: { look: under, focus: 6, cam: { from: [-11, 8.6, 6.2], to: [5.5, 9.2, 6.0], lookFrom: [-14, 10, 0.8], lookTo: [4, 10.6, 0.6], fov: 50, ease: "linear" },
    Body: B((t) => (
      <UnderSea surface={16}>
        <DazzleShip pos={[0, 16, 0]} seed={1} smoke={false} wake={0} roll={0.4} />
        <Torpedo pos={lerp([-18, 9.5, 1.5], [6, 10.5, 0.5], k(t, 0, 1.9, Easing.linear))} rotY={0.04} />
      </UnderSea>
    )) },
  // "Kedengarannya gila, kan?"
  3: { look: sea, focus: 2.9, cam: { from: [9.3, 3.25, 1.85], to: [8.9, 3.15, 1.6], lookFrom: [6.6, 3.0, 0.4], fov: 46 },
    Body: B(() => (
      <OpenSea><DazzleShip seed={1} />
        <Toon spec={C.pelaut} pose={{ armL: "shrug", armR: "shrug", eyes: "wide", mouth: "o", talk: true }} pos={[6.6, DECK, 0.4]} />
      </OpenSea>
    )) },
  // "Tapi di Perang Dunia I, ide ini dipakai sungguhan."
  4: { look: sea, focus: 60, cam: { from: [-38, 30, 64], to: [-12, 21, 52], lookFrom: [0, 0, -30], lookTo: [10, 0, -40], fov: 46 },
    Body: B(() => <OpenSea><DazzleShip seed={1} /><DazzleShip pos={[-30, 0, -26]} seed={5} /><DazzleShip pos={[24, 0, -44]} seed={6} rotY={0.06} /><Convoy /></OpenSea>) },
  // "Ini Perang Dunia I."
  5: { look: sea, focus: 6, cam: { from: [4.5, 1.1, 7], to: [3.6, 1.3, 5.8], lookFrom: [0, 2.2, 0], lookTo: [0, 2.6, 0], fov: 46 },
    Body: B((t) => <OpenSea><Periscope rise={k(t, 0.1, 1.3)} /><DazzleShip pos={[-70, 0, -140]} rotY={0.3} seed={2} /></OpenSea>) },
  // "Di bawah laut, kapten kapal selam mengintip lewat periskop."
  6: { look: sub, focus: 4.4, cam: { from: [3.3, 2.1, 5.3], to: [2.5, 1.95, 4.3], lookFrom: [0.2, 1.7, 0.6], fov: 50 },
    Body: B(() => <SubRoom><Toon spec={C.kapten} pose={{ armL: "up", armR: "up", eyes: "half", mouth: "flat" }} pos={[0.25, 0, 1.05]} /></SubRoom>) },
  // "Dia menunggu kapal sekutu lewat,"
  7: { look: sea, focus: 70, cam: { from: [0, 2.2, 0], to: [0.4, 2.2, 0], lookFrom: [-10, 2.2, -70], lookTo: [-4, 2.2, -70], fov: 20 },
    Body: B((t) => <OpenSea><DazzleShip pos={lerp([-26, 0, -72], [-14, 0, -72], k(t, 0, 2, Easing.linear))} seed={1} /></OpenSea>),
    Overlay: PeriscopeView },
  // "lalu bersiap menembakkan torpedo ke arahnya."
  8: { look: under, focus: 17, cam: { from: [2, 3.2, 19], to: [9, 4, 17.5], lookFrom: [4, 6, 0], lookTo: [13, 6.2, 0], fov: 50 },
    Body: B((t) => (
      <UnderSea surface={16}>
        <Submarine pos={[0, 6, 0]} />
        {t > 0.7 ? <Torpedo pos={[9 + (t - 0.7) * 7, 6.2, 0]} /> : null}
      </UnderSea>
    )) },
  // "Kapal-kapal itu dicat pola geometris yang ramai."
  9: { look: sea, focus: 9, cam: { from: [10, 2.4, 9.5], to: [-6, 2.6, 9.5], lookFrom: [10, 1.6, 0], lookTo: [-6, 1.8, 0], fov: 42, ease: "linear" },
    Body: B(() => <OpenSea><DazzleShip seed={1} /></OpenSea>) },
  // "Dari jauh, mirip kain pasar raksasa yang mengapung."
  10: { look: sea, focus: 70, cam: { from: [58, 7, 66], to: [50, 6, 56], lookFrom: [0, 4, 0], fov: 40 },
    Body: B(() => <OpenSea><DazzleShip seed={1} /><Bunting /><Convoy /></OpenSea>) },
  // "Sang kapten kapal selam mengernyit, bingung menatapnya."
  11: { look: sub, focus: 2.4, cam: { from: [1.5, 1.95, 2.9], to: [1.2, 1.9, 2.45], lookFrom: [0.25, 1.85, 1.05], fov: 46 },
    Body: B((t) => <SubRoom><Toon spec={C.kapten} pose={{ armL: t < 1.2 ? "up" : "hips", armR: "up", eyes: t < 1.2 ? "angry" : "wide", mouth: "wavy", look: 0.6 }} pos={[0.25, 0, 1.05]} /></SubRoom>) },
  // "Soalnya, tujuannya bukan bersembunyi."
  12: { look: sea, focus: 40, cam: { from: [0, 2.4, 0], to: [0, 2.4, -2], lookFrom: [0, 2.6, -40], fov: 16, fovTo: 13 },
    Body: B(() => <OpenSea><DazzleShip pos={[0, 0, -42]} rotY={0.25} seed={1} /></OpenSea>),
    Overlay: PeriscopeView },
  // "Cat itu diklaim mengacaukan tebakan jarak, arah haluan, dan kecepatan."
  13: { look: sub, focus: 4.2, cam: { from: [2.6, 4.4, 4.2], to: [1.7, 3.6, 3.2], lookFrom: [0, 1.1, 0], lookTo: [0.2, 1.1, -0.2], fov: 46 },
    Body: B((t) => (
      <ChartTable>
        <DazzleShip pos={[0.4, 1.19, 0.2]} rotY={0.4} scale={0.055} seed={1} smoke={false} wake={0} roll={0} />
        <Submarine pos={[-1.8, 1.16, 1.0]} rotY={0.6} scale={0.05} />
        <Arrow pos={[0.4, 1.13, 0.2]} angle={2.4} length={1.4} grow={k(t, 1.84, 2.3)} color="#e0563f" />
        <Arrow pos={[0.4, 1.13, 0.2]} angle={0.9} length={1.2} grow={k(t, 2.6, 3.0)} color="#f2b632" />
        <Arrow pos={[0.4, 1.13, 0.2]} angle={-0.5} length={1.7} grow={k(t, 3.66, 4.1)} color="#3f7fc9" />
        <Toon spec={C.kapten} pose={{ armL: t < 3.7 ? "point" : "shrug", armR: t < 3.7 ? "hips" : "shrug", eyes: t < 3.7 ? "half" : "wide", mouth: "flat" }} pos={[-3.2, 0, 0.6]} />
      </ChartTable>
    )) },
  // "Seperti melempar bola ke teman yang sedang berlari:"
  14: { look: park, focus: 6, cam: { from: [-0.4, 1.15, 6.2], to: [0.6, 1.15, 5.8], lookFrom: [-0.6, 0.9, 0], lookTo: [0.8, 0.9, 0], fov: 50 },
    Body: B((t) => {
      const u = k(t, 0.6, 2.4, Easing.linear);
      const ball = lerp([-1.75, 1.15, 0.2], [2.6, 0.3, 0.5], u);
      ball[1] += Math.sin(u * Math.PI) * 2.4;
      return (
        <Park>
          <Toon spec={C.anak1} pose={{ armR: t < 0.7 ? "up" : "point", armL: "down", eyes: "happy", mouth: "grin" }} pos={[-2.1, 0, 0]} />
          <Toon spec={C.anak2} pose={{ eyes: "happy", mouth: "open", armL: "up", armR: "up" }} pos={[0, 0, 0]} path={{ from: [-1, 0, 0.5], to: [4.2, 0, 0.5], start: 0, end: 2.7 }} seed={2} />
          {t > 0.55 ? <Ball pos={ball} /> : null}
        </Park>
      );
    }) },
  // "tebakan meleset sedikit, bola jatuh kosong."
  15: { look: park, focus: 4.6, cam: { from: [3.2, 1.05, 5.2], to: [3.5, 1.0, 4.6], lookFrom: [3.4, 0.75, 0.4], fov: 48 },
    Body: B((t) => {
      const land = k(t, 0, 1.68, Easing.in(Easing.quad));
      const bounce = Math.abs(Math.sin(Math.max(0, t - 1.68) * 7)) * Math.exp(-Math.max(0, t - 1.68) * 2.5) * 0.6;
      const ball: V3 = t < 1.68 ? lerp([2.0, 2.2, 0.5], [2.4, 0.22, 0.5], land) : [2.4 + (t - 1.68) * 0.5, 0.22 + bounce, 0.5];
      return (
        <Park>
          <Toon spec={C.anak2} pose={{ eyes: t < 1.7 ? "wide" : "sad", mouth: t < 1.7 ? "o" : "frown", armL: t < 1.7 ? "up" : "shrug", armR: t < 1.7 ? "up" : "shrug", look: -1 }} pos={[4.4, 0, 0.5]} seed={2} />
          <Ball pos={ball} />
        </Park>
      );
    }) },
  // "Penelitian menunjukkan pola ini bisa mengacaukan persepsi kecepatan,"
  16: { look: lab, focus: 4.6, cam: { from: [1.6, 2.3, 6.6], to: [1.3, 2.15, 5.8], lookFrom: [0.8, 1.4, 0.9], fov: 52 },
    Body: B((t) => (
      <TestRoom>
        <Cyl r={0.9} h={0.08} pos={[1.5, 1.14, 0]} color="#8a6238" />
        <DazzleShip pos={[1.5, 1.26, 0]} rotY={t * 0.35} scale={0.06} seed={1} smoke={false} wake={0} roll={0} />
        <Box size={[0.22, 0.22, 0.9]} pos={[0.55, 1.55, 1.55]} rot={[0, -0.6, 0]} color="#3a3f48" />
        <Toon spec={C.ilmuwan} pose={{ armL: "hold", armR: "hold", eyes: "half", mouth: "flat" }} pos={[0.05, 0, 2.15]} />
      </TestRoom>
    )) },
  // "paling besar pada kapal yang melaju kencang."
  17: { look: sea, focus: 13, cam: { from: [12, 3.2, 13], to: [-2, 3.2, 13], lookFrom: [10, 2.2, 0], lookTo: [-1, 2.2, 0], fov: 46, ease: "linear" },
    Body: B(() => <OpenSea><DazzleShip seed={1} wake={1.6} /></OpenSea>) },
  // "Untuk arah, efeknya mungkin hanya jalan bila kapalnya cukup cepat."
  18: { look: sea, focus: 50, cam: { from: [8, 46, 30], to: [4, 40, 24], lookFrom: [0, 0, 0], fov: 42 },
    Body: B((t) => <OpenSea islands={false}><DazzleShip seed={1} rotY={k(t, 0.2, 3.4, Easing.inOut(Easing.sin)) * 0.7} wake={1.2} /></OpenSea>) },
  // "Eksperimen 1919 melaporkan salah arah hingga 60°,"
  19: { look: lab, focus: 3.4, cam: { from: [3.4, 3.4, 3.8], to: [3.0, 3.0, 3.1], lookFrom: [2.2, 1.2, 0.3], fov: 46 },
    Body: B((t) => (
      <TestRoom>
        <Cyl r={0.9} h={0.08} pos={[1.5, 1.14, 0]} color="#8a6238" />
        <DazzleShip pos={[1.5, 1.26, 0]} rotY={0.3} scale={0.06} seed={1} smoke={false} wake={0} roll={0} />
        <Protractor pos={[3.0, 1.125, 0.9]} />
        <Arrow pos={[3.0, 1.135, 0.9]} angle={(60 * Math.PI / 180) * k(t, 2.5, 3.0)} length={1.1} grow={1} color="#e0563f" />
      </TestRoom>
    )) },
  // "tapi hitung ulang cuma sekitar 7°."
  20: { look: lab, focus: 3.2, cam: { from: [2.6, 2.2, 5.4], to: [2.4, 2.1, 4.8], lookFrom: [2.2, 1.35, 1.4], fov: 50 },
    Body: B((t) => (
      <TestRoom>
        <Protractor pos={[3.0, 1.125, 0.9]} />
        <Arrow pos={[3.0, 1.135, 0.9]} angle={(Math.PI / 180) * (60 - 53 * k(t, 1.2, 1.7))} length={1.1} grow={1} color="#e0563f" />
        <Toon spec={C.ilmuwan} pose={{ armL: "hold", prop: "newspaper", propHand: "L", eyes: t < 1.5 ? "wide" : "half", mouth: t < 1.5 ? "o" : "flat" }} pos={[1.55, 0, 2.3]} />
      </TestRoom>
    )) },
  // "Di dunia nyata, belum terbukti."
  21: { look: sea, focus: 2.9, cam: { from: [9.3, 3.2, -1.85], to: [8.9, 3.15, -1.6], lookFrom: [6.6, 3.0, -0.4], fov: 46 },
    Body: B(() => <OpenSea><DazzleShip seed={1} /><Toon spec={C.pelaut} pose={{ armL: "shrug", armR: "shrug", eyes: "half", mouth: "wavy" }} pos={[6.6, DECK, -0.4]} /></OpenSea>) },
  // "Jadi, cara bersembunyi dari torpedo?"
  22: { look: under, focus: 10, cam: { from: [2, 1.3, 10], to: [1.2, 1.6, 8.6], lookFrom: [0, 12, 0], lookTo: [1, 13, 0], fov: 58 },
    Body: B((t) => (
      <UnderSea surface={16}>
        <DazzleShip pos={[0, 16, 0]} rotY={0.5} seed={1} smoke={false} wake={0} roll={0.4} />
        <Torpedo pos={lerp([-16, 11, -2], [8, 11.5, 1], k(t, 0, 2.0, Easing.linear))} rotY={-0.1} />
      </UnderSea>
    )) },
  // "Sekutu mengecat kapalnya supaya semakin mencolok."
  23: { look: sea, focus: 24, cam: { from: [17, 5, 15], to: [31, 12, 29], lookFrom: [1, 3.4, 0], lookTo: [0, 3, 0], fov: 42 },
    Body: B(() => <OpenSea><DazzleShip seed={1} /><Convoy /></OpenSea>) },
};
