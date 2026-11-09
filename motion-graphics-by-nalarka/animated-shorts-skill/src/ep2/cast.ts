import type { ToonSpec } from "../engine/draw";
export const C: Record<string, ToonSpec> = {
  kapten: { hat: "cabbie", hatColor: "#1f2a44", band: "#c9a227", coat: "#1f2a44", buttons: "#c9a227", vest: "#e9e4d8", hair: "#3a2a1e", beard: true },
  pelaut: { hat: "flatcap", hatColor: "#eef2f6", coat: "#2f4f8f", scarf: "#c23a2e", vest: "#eef2f6", hair: "#5a3a26" },
  ilmuwan: { hat: "none", coat: "#eeeeea", vest: "#7a3a2a", hair: "#d9d4c8", glasses: true, moustache: true },
  anak1: { hat: "flatcap", hatColor: "#c23a2e", coat: "#e0563f", vest: "#f2b632", hair: "#3a2a1e", height: 0.62, wide: 0.95 },
  anak2: { hat: "none", coat: "#3f7fc9", vest: "#eef2f6", hair: "#1e1612", height: 0.62, wide: 0.95 },
};
