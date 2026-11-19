// Karaoke captions: a short phrase (1-5 words) sits low-centre (y 1278) in Figtree ExtraBold. Words not said yet are
// dim; each word lights up white the moment it's spoken; key words (marked *) are amber, dim amber before they're said.
// A script line may set "caps": "Most beginners *strike | and *miss." ("|" = next phrase, "*" = amber word). Use the
// SAME words as "text" (you may write "ninety-seven" as "97": the count of words must match, then times map 1:1;
// a caption word that stands for several spoken words says how many: "*1653{2}" = "sixteen fifty-three").
// Without "caps", phrases are made automatically (≤ 4 words, broken after punctuation) with no amber word.
import { ctx, clamp, seg } from './lib.js';
import { T, lineWords } from './timing.js';

export const CAP = { y: 1278, size: 56, maxW: 940, white: '#FFFFFF', dim: 'rgba(214,226,224,0.46)', amber: '#F7BF5F', amberDim: 'rgba(247,191,95,0.42)' };
let caps = [];

function autoChunks(words) {
  const out = []; let cur = [];
  words.forEach((w, i) => { cur.push(i); const len = cur.map((k) => words[k]).join(' ').length; if (/[,.!?;:]$/.test(w) || cur.length >= 4 || len > 22) { out.push(cur); cur = []; } });
  if (cur.length) out.push(cur);
  return out.map((c) => c.map((k) => words[k]).join(' '));
}

export function buildCaptions(script) {
  caps = [];
  script.lines.forEach((ln, i) => {
    const ws = lineWords(i); if (!ws.length) return;
    const textWords = ln.text.split(/\s+/).filter(Boolean);
    const chunks = (ln.caps ? ln.caps.split('|') : autoChunks(textWords)).map((c) => c.trim()).filter(Boolean);
    const capWords = chunks.map((c) => c.split(/\s+/).map((w) => { const m = w.match(/\{(\d+)\}$/); return { w: w.replace(/\{\d+\}$/, ''), span: m ? +m[1] : 1 }; }));
    const n = capWords.flat().reduce((a, w) => a + w.span, 0);
    let k = 0;
    capWords.forEach((cw) => {
      const words = cw.map(({ w, span }) => {
        const at = (j) => (n === ws.length ? Math.min(ws.length - 1, j) : Math.min(ws.length - 1, Math.round(j * (ws.length - 1) / Math.max(1, n - 1))));
        const a = at(k), b = at(k + span - 1); k += span;
        return { txt: w.replace(/\*/g, ''), hi: w.startsWith('*'), s: ws[a].s, e: ws[b].e };
      });
      caps.push({ line: i, s: words[0].s - 0.12, words });
    });
  });
  caps.forEach((c, k) => { const next = caps[k + 1], lineEnd = T.lines[c.line].end; c.e = next ? (next.s - lineEnd > 0.6 && next.line !== c.line ? lineEnd + 0.35 : next.s) : T.dur; });
  return caps;
}
export const captionList = () => caps;

/** draw a phrase; `at` = film time (words with s <= at are lit). Also used by the style sheet with a fixed `at`. */
export function captionWords(words, at, x = 540, y = CAP.y, alpha = 1) {
  const size = CAP.size;
  ctx.save(); ctx.font = `800 ${size}px Figtree`; ctx.letterSpacing = '0px'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const sp = size * 0.27, wd = words.map((w) => ctx.measureText(w.txt).width), total = wd.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
  const fit = Math.min(1, CAP.maxW / total);
  ctx.translate(x, y); ctx.scale(fit, fit);
  let cx = -total / 2;
  words.forEach((w, i) => {
    const lit = clamp((at - w.s + 0.04) / 0.09);
    ctx.globalAlpha = alpha;
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
    ctx.fillStyle = w.hi ? CAP.amberDim : CAP.dim; ctx.fillText(w.txt, cx, 0);
    if (lit > 0) { ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.globalAlpha = alpha * lit; ctx.fillStyle = w.hi ? CAP.amber : CAP.white; ctx.fillText(w.txt, cx, 0); }
    cx += wd[i] + sp;
  });
  ctx.restore();
}
/** a plain phrase for the style sheet: "Most beginners *strike" with the first `lit` words said */
export function captionText(text, lit = 99, x = 540, y = CAP.y) {
  const words = text.split(/\s+/).map((w, i) => ({ txt: w.replace('*', ''), hi: w.startsWith('*'), s: i < lit ? 0 : 1 }));
  captionWords(words, 0.5, x, y);
}
export function drawCaption(t, hide = false) {
  if (hide) return;
  const c = caps.find((c) => t >= c.s && t < c.e); if (!c) return;
  const a = Math.min(seg(t, c.s, c.s + 0.12), 1 - seg(t, c.e - 0.08, c.e));
  captionWords(c.words, t, 540, CAP.y, a);
}
