// The Field Guide overlay kit (2D, drawn over the 3D frame). Calm, premium, app-like: dark glass panels, Figtree for
// labels, Playfair Display Italic for titles and quotes, amber for what matters, ice blue for "all is well".
// Every component takes k (0..1): its appear/leave amount. k ramps in with a soft blur-to-sharp (see `life`).
//   chip(text, { k, tone, icon, t })          the big status badge at the top: [icon tile] WORD
//   arrowLabel(x, y, text, { k, dir, tone })   a glowing arrow + small caps word ("↓ WEIGHTS")
//   label(x, y, text, { k, tone, size })       a big glowing word or number over the picture
//   tag(x, y, text, { k, to })                 a small dark pill with an optional leader line to a point
//   meter({ label, value, frac, tone, k })     a top panel with a live number and a bar
//   titleCard({ kicker, l1, l2, k, y })        series kicker + two-line italic title (white / amber)
//   quoteCard({ year, text, k, y })            a dark card: amber year + italic quote (*words* in amber)
//   pill(text, { k, y })                       amber number pill ("370+ YEARS")
//   recap({ title, rows, lit, footer, k })     the save-it list card (rows light up one by one)
//   endCard({ kicker, title, k })
//   ICONS.<name>(g, w, h, t)                   tiny diagrams for chip tiles and recap rows
//   life(t, t0, t1, fin, fout)                 0..1 envelope for a component living from t0 to t1
import { ctx, W, clamp, seg, eo } from './lib.js';

export const TONE = {
  blue: ['#D9EEFF', '#93C6F6', 'rgba(140,195,255,0.55)'],
  amber: ['#FFD98F', '#F2B14B', 'rgba(247,180,80,0.55)'],
  salmon: ['#FFB4A0', '#F07C62', 'rgba(240,124,98,0.5)'],
  lime: ['#E6FA9C', '#BDE35A', 'rgba(200,240,100,0.5)'],
  white: ['#FFFFFF', '#DCDCDC', 'rgba(255,255,255,0.35)'],
};
export const COL = { amber: '#F7BF5F', blue: '#A9D3FF', salmon: '#F2876F', lime: '#C9EE6B', cream: '#F4ECDD', panel: 'rgba(22,21,22,0.74)', edge: 'rgba(255,255,255,0.10)' };

export const life = (t, t0, t1, fin = 0.3, fout = 0.3) => Math.min(eo(seg(t, t0, t0 + fin)), 1 - seg(t, t1 - fout, t1));
/** wrap a component's drawing in its appear effect: fade + blur + slight rise */
function appear(k, draw, cx = 540, cy = 0) {
  if (k <= 0.001) return;
  ctx.save(); ctx.globalAlpha *= clamp(k);
  const b = (1 - k) * 10; if (b > 0.3) ctx.filter = `blur(${b.toFixed(1)}px)`;
  const s = 0.94 + 0.06 * k; ctx.translate(cx, cy + (1 - k) * 12); ctx.scale(s, s); ctx.translate(-cx, -cy);
  draw(); ctx.restore();
}
function panel(x, y, w, h, r = 26, fill = COL.panel) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 8;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, r); ctx.strokeStyle = COL.edge; ctx.lineWidth = 2; ctx.stroke();
}
function glowText(text, x, y, font, tone, spacing = '0px', align = 'left') {
  const [a, b, glow] = TONE[tone] || TONE.white;
  ctx.font = font; ctx.letterSpacing = spacing; ctx.textAlign = align; ctx.textBaseline = 'middle';
  const m = ctx.measureText(text), x0 = align === 'center' ? x - m.width / 2 : align === 'right' ? x - m.width : x;
  const g = ctx.createLinearGradient(0, y - m.actualBoundingBoxAscent, 0, y + m.actualBoundingBoxDescent); g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 22; ctx.fillStyle = g; ctx.fillText(text, x, y); ctx.restore();
  ctx.fillStyle = g; ctx.fillText(text, x, y); ctx.letterSpacing = '0px';
  return { x0, w: m.width };
}

export function chip(text, { k = 1, tone = 'blue', icon = null, t = 0, y = 282, x = 540 } = {}) {
  appear(k, () => {
    ctx.font = '900 80px Figtree'; ctx.letterSpacing = '4px'; const tw = ctx.measureText(text).width; ctx.letterSpacing = '0px';
    const tile = icon ? 168 : 0, h = 160, w = tw + tile + (icon ? 96 : 84), x0 = x - w / 2, y0 = y - h / 2;
    panel(x0, y0, w, h, 30);
    if (icon) {
      ctx.save(); ctx.beginPath(); ctx.roundRect(x0 + 14, y0 + 14, tile, h - 28, 20); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill(); ctx.clip();
      ctx.translate(x0 + 14, y0 + 14); icon(ctx, tile, h - 28, t); ctx.restore();
    }
    glowText(text, x0 + (icon ? tile + 48 : 42), y + 3, '900 80px Figtree', tone, '4px');
  }, x, y);
}

export function arrowLabel(x, y, text, { k = 1, dir = 'down', tone = 'amber', len = 70, size = 38 } = {}) {
  appear(k, () => {
    const [, c, glow] = TONE[tone]; const sgn = dir === 'down' ? 1 : -1, y0 = y - sgn * len / 2, y1 = y + sgn * len / 2;
    ctx.save(); ctx.shadowColor = glow; ctx.shadowBlur = 16; ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1 - sgn * 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 13, y1 - sgn * 16); ctx.lineTo(x, y1); ctx.lineTo(x + 13, y1 - sgn * 16); ctx.stroke(); ctx.restore();
    glowText(text, x + 22, y + (dir === 'down' ? 8 : -8), `800 ${size}px Figtree`, tone, '3px');
  }, x, y);
}

/** a big glowing word or number floating over the picture ("97° of sky") */
export function label(x, y, text, { k = 1, tone = 'amber', size = 60 } = {}) {
  appear(k, () => { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 20; glowText(text, x, y, `900 ${size}px Figtree`, tone, '2px', 'center'); ctx.restore(); }, x, y);
}

export function tag(x, y, text, { k = 1, to = null, size = 30 } = {}) {
  appear(k, () => {
    ctx.font = `700 ${size}px Figtree`; const w = ctx.measureText(text).width + 34, h = size + 22;
    if (to) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(to[0], to[1]); ctx.stroke(); ctx.beginPath(); ctx.arc(to[0], to[1], 6, 0, 7); ctx.fillStyle = COL.amber; ctx.fill(); ctx.restore(); }
    ctx.save(); ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fillStyle = 'rgba(28,26,26,0.82)'; ctx.fill(); ctx.strokeStyle = COL.edge; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 1);
  }, x, y);
}

export function meter({ label = 'Fish feels', value = '0 g', frac = 0.5, tone = 'salmon', k = 1, y = 232 } = {}) {
  appear(k, () => {
    const x0 = 162, w = 756, h = 168, y0 = y - h / 2, [a, b] = TONE[tone];
    panel(x0, y0, w, h, 30);
    ctx.font = '800 44px Figtree'; ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, x0 + 38, y0 + 62);
    glowText(value, x0 + w - 38, y0 + 58, '900 66px Figtree', tone, '0px', 'right');
    const bx = x0 + 38, bw = w - 76, by = y0 + 112, bh = 26;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, bh / 2); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
    const f = clamp(frac); if (f > 0.005) { const g = ctx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, a); g.addColorStop(1, b); ctx.beginPath(); ctx.roundRect(bx, by, Math.max(bh, bw * f), bh, bh / 2); ctx.fillStyle = g; ctx.fill(); }
  }, 540, y);
}

export function titleCard({ kicker = 'THE POND SERIES', l1 = '', l2 = '', k = 1, y = 330 } = {}) {
  appear(k, () => {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 24;
    ctx.font = '800 30px Figtree'; ctx.letterSpacing = '7px'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillText(kicker, 540, y - 28); ctx.letterSpacing = '0px';
    ctx.font = 'italic 700 92px "Playfair Display"'; ctx.fillStyle = '#FFFFFF'; ctx.fillText(l1, 540, y + 64);
    ctx.fillStyle = COL.amber; ctx.fillText(l2, 540, y + 166);
    ctx.restore();
  }, 540, y + 60);
}

/** quote text: words wrapped in *stars* are amber */
function richLines(text, font, maxW) {
  ctx.font = font; const words = text.split(/\s+/), lines = [[]]; let w = 0;
  const sp = ctx.measureText(' ').width;
  words.forEach((raw) => { const hi = raw.includes('*'), txt = raw.replace(/\*/g, ''), ww = ctx.measureText(txt).width; if (w + ww > maxW && lines[lines.length - 1].length) { lines.push([]); w = 0; } lines[lines.length - 1].push({ txt, hi, w: ww }); w += ww + sp; });
  return { lines, sp };
}
export function quoteCard({ year = '1653', text = '', k = 1, y = 300, size = 54 } = {}) {
  appear(k, () => {
    const font = `italic 600 ${size}px "Playfair Display"`, { lines, sp } = richLines(text, font, 840), lh = size * 1.22;
    const h = 120 + lines.length * lh, y0 = y - 60;
    panel(70, y0, 940, h, 28, 'rgba(34,28,22,0.80)');
    ctx.font = '800 38px Figtree'; ctx.letterSpacing = '6px'; ctx.fillStyle = COL.amber; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(year, 540, y0 + 52); ctx.letterSpacing = '0px';
    ctx.font = font; ctx.textAlign = 'left';
    lines.forEach((ln, i) => { const tw = ln.reduce((a, w) => a + w.w, 0) + sp * (ln.length - 1); let x = 540 - tw / 2; ln.forEach((w) => { ctx.fillStyle = w.hi ? COL.amber : COL.cream; ctx.fillText(w.txt, x, y0 + 112 + i * lh); x += w.w + sp; }); });
  }, 540, y);
}
export function pill(text, { k = 1, y = 280 } = {}) {
  appear(k, () => {
    ctx.font = '900 46px Figtree'; ctx.letterSpacing = '4px'; const w = ctx.measureText(text).width + 70; ctx.letterSpacing = '0px';
    ctx.save(); ctx.beginPath(); ctx.roundRect(540 - w / 2, y - 42, w, 84, 42); ctx.fillStyle = 'rgba(30,26,22,0.72)'; ctx.fill(); ctx.restore();
    glowText(text, 540, y + 2, '900 46px Figtree', 'amber', '4px', 'center');
  }, 540, y);
}

/**
 * The save-it card. rows: [{ word, tone, sub, icon }], lit: how many rows are lit (fractional = the next one fading in).
 * The frame behind is blurred and darkened by the caller (blitBlur).
 */
export function recap({ title = ['Stay', 'invisible'], rows = [], lit = 0, footer = 'Save it for your next trip', k = 1, t = 0, saved = 0 } = {}) {
  appear(k, () => {
    const x0 = 38, w = 1004, rh = 196, top = 240, h = 230 + rows.length * rh + 120, y0 = top - 70;
    panel(x0, y0, w, h, 36, 'rgba(16,16,18,0.82)');
    ctx.font = 'italic 800 92px "Playfair Display"'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const a = ctx.measureText(title[0] + ' ').width, b = ctx.measureText(title[1]).width, tx = 540 - (a + b) / 2;
    ctx.fillStyle = '#FFFFFF'; ctx.fillText(title[0] + ' ', tx, top + 40); ctx.fillStyle = COL.amber; ctx.fillText(title[1], tx + a, top + 40);
    rows.forEach((r, i) => {
      const yy = top + 150 + i * rh, on = clamp(lit - i), al = 0.22 + 0.78 * on;
      if (i > 0) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0 + 36, yy - 18, w - 72, 2); }
      ctx.save(); ctx.globalAlpha *= al;
      ctx.save(); ctx.beginPath(); ctx.roundRect(x0 + 38, yy, 222, 166, 22); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); ctx.clip(); ctx.translate(x0 + 38, yy); r.icon && r.icon(ctx, 222, 166, on > 0.5 ? t : 0); ctx.restore();
      const g = on > 0.5 ? r.tone : 'white';
      if (on > 0.5) glowText(r.word, x0 + 296, yy + 56, '900 76px Figtree', g, '2px'); else { ctx.font = '900 76px Figtree'; ctx.letterSpacing = '2px'; ctx.fillStyle = (TONE[r.tone] || TONE.white)[1]; ctx.globalAlpha *= 0.6; ctx.fillText(r.word, x0 + 296, yy + 56); ctx.letterSpacing = '0px'; ctx.globalAlpha /= 0.6; }
      ctx.font = '700 46px Figtree'; ctx.fillStyle = '#FFFFFF'; ctx.fillText(r.sub, x0 + 296, yy + 124);
      ctx.restore();
    });
    const fy = top + 150 + rows.length * rh + 30;
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0 + 36, fy - 34, w - 72, 2);
    ctx.font = '800 50px Figtree'; const fw = ctx.measureText(footer).width, fx = 540 - fw / 2 + 26;
    ctx.save(); ctx.translate(fx - 56, fy + 2); ctx.beginPath(); ctx.moveTo(-15, -26); ctx.lineTo(15, -26); ctx.lineTo(15, 26); ctx.lineTo(0, 14); ctx.lineTo(-15, 26); ctx.closePath();
    ctx.fillStyle = COL.amber; ctx.globalAlpha *= 0.35 + 0.65 * clamp(saved + lit / Math.max(1, rows.length)); ctx.fill(); ctx.restore();
    ctx.fillStyle = COL.amber; ctx.textAlign = 'left'; ctx.fillText(footer, fx, fy + 4);
  }, 540, 900);
}
export function endCard({ kicker = 'THE POND SERIES', title = 'See you at the water', k = 1, y = 900 } = {}) {
  appear(k, () => {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 24; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 30px Figtree'; ctx.letterSpacing = '8px'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(kicker, 540, y - 70); ctx.letterSpacing = '0px';
    ctx.font = 'italic 700 84px "Playfair Display"'; ctx.fillStyle = COL.cream; ctx.fillText(title, 540, y + 20);
    ctx.restore();
  }, 540, y);
}

/** draw the current 3D frame blurred and dimmed (behind cards) */
export function blitBlur(src, blur = 16, dim = 0.5) {
  ctx.save(); ctx.filter = `blur(${blur}px) brightness(${dim})`; ctx.drawImage(src, -40, -40, W + 80, 1920 + 80); ctx.restore();
}

// ---------- icons: little diagrams in the chip tile / recap row (g = context, w × h box, t = time) ----------
const waterLine = (g, w, y) => { g.strokeStyle = 'rgba(200,225,240,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.1, y); g.lineTo(w * 0.9, y); g.stroke(); };
const miniBob = (g, x, y, r = 16) => { g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.fillStyle = '#E2342F'; g.fill(); g.beginPath(); g.arc(x, y, r, 0, Math.PI); g.fillStyle = '#F2EFE8'; g.fill(); g.fillStyle = '#EDE6D8'; g.fillRect(x - 2.5, y - r - 9, 5, 10); };
export const ICONS = {
  float(g, w, h, t) { const y = h * 0.52; waterLine(g, w, y); miniBob(g, w / 2, y + Math.sin(t * 2) * 2); },
  rings(g, w, h, t) { const y = h * 0.52; waterLine(g, w, y); [0, 0.5].forEach((o) => { const p = ((t * 0.8 + o) % 1); g.strokeStyle = `rgba(220,235,245,${0.7 * (1 - p)})`; g.lineWidth = 2.5; g.beginPath(); g.ellipse(w / 2, y + 2, 18 + p * 50, 5 + p * 10, 0, 0, 7); g.stroke(); }); miniBob(g, w / 2, y + Math.abs(Math.sin(t * 6)) * 4); },
  under(g, w, h, t) { const y = h * 0.4; g.fillStyle = 'rgba(70,120,125,0.75)'; g.fillRect(0, y, w, h - y); waterLine(g, w, y); miniBob(g, w / 2, y + 34 + Math.sin(t * 2) * 3); },
  window(g, w, h, t) {   // a fish looking up through its circle of sky
    const y = h * 0.3; g.fillStyle = 'rgba(60,110,115,0.75)'; g.fillRect(0, y, w, h - y);
    g.fillStyle = 'rgba(255,236,190,0.9)'; g.beginPath(); g.ellipse(w / 2, y, w * 0.26, 7, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,236,190,0.75)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(w / 2 - w * 0.26, y); g.lineTo(w / 2, h * 0.78); g.lineTo(w / 2 + w * 0.26, y); g.stroke();
    fishGlyph(g, w / 2, h * 0.82, 0.8, 'rgba(232,170,80,0.95)'); waterLine(g, w, y);
  },
  mirror(g, w, h, t) { const y = h * 0.3; g.fillStyle = 'rgba(60,110,115,0.75)'; g.fillRect(0, y, w, h - y); waterLine(g, w, y); g.fillStyle = 'rgba(200,230,235,0.35)'; g.fillRect(w * 0.1, y + 4, w * 0.8, 10); fishGlyph(g, w * 0.5, h * 0.72, 0.8, 'rgba(232,170,80,0.95)'); fishGlyph(g, w * 0.5, y + 22, 0.55, 'rgba(232,170,80,0.35)', true); },
  lateral(g, w, h, t) { fishGlyph(g, w / 2, h / 2, 1.5, 'rgba(232,170,80,0.95)'); for (let i = 0; i < 8; i++) { const x = w / 2 - 44 + i * 11, on = Math.max(0, Math.sin(t * 8 - i)); g.fillStyle = `rgba(255,215,130,${0.5 + 0.5 * on})`; g.beginPath(); g.arc(x, h / 2 - 4, 2.6 + on * 1.5, 0, 7); g.fill(); } },
  boot(g, w, h, t) { const y = h * 0.62; g.fillStyle = '#7A5A3A'; g.beginPath(); g.roundRect(w / 2 - 22, y - 50, 30, 46, 5); g.roundRect(w / 2 - 22, y - 12, 56, 16, 5); g.fill(); g.strokeStyle = 'rgba(200,225,240,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.1, y + 6); g.lineTo(w * 0.9, y + 6); g.stroke(); [1, 2, 3].forEach((i) => { const p = ((t * 1.2 + i / 3) % 1); g.strokeStyle = `rgba(247,191,95,${0.85 * (1 - p)})`; g.beginPath(); g.arc(w / 2, y + 6, 20 + p * 46, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }); },
  shadow(g, w, h, t) { const y = h * 0.42; g.fillStyle = 'rgba(60,110,115,0.75)'; g.fillRect(0, y, w, h - y); waterLine(g, w, y); const x = w * (0.25 + ((t * 0.25) % 1) * 0.5); g.fillStyle = 'rgba(10,20,22,0.7)'; g.beginPath(); g.ellipse(x, h * 0.75, 30, 8, 0, 0, 7); g.fill(); g.strokeStyle = '#26282C'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 22, y - 30); g.quadraticCurveTo(x - 8, y - 44, x, y - 30); g.quadraticCurveTo(x + 8, y - 44, x + 22, y - 30); g.stroke(); },
  crouch(g, w, h, t) { const y = h * 0.74; g.strokeStyle = 'rgba(200,225,240,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.08, y); g.lineTo(w * 0.92, y); g.stroke(); g.fillStyle = '#C2452F'; g.beginPath(); g.roundRect(w * 0.36, y - 50, 30, 30, 8); g.fill(); g.fillStyle = '#262833'; g.beginPath(); g.roundRect(w * 0.33, y - 22, 46, 20, 6); g.fill(); g.fillStyle = '#B89C66'; g.beginPath(); g.ellipse(w * 0.41, y - 58, 24, 5, 0, 0, 7); g.fill(); g.strokeStyle = '#2A2C30'; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.47, y - 36); g.lineTo(w * 0.86, y - 64); g.stroke(); },
  quiet(g, w, h, t) { const y = h * 0.5; g.strokeStyle = 'rgba(247,191,95,0.95)'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2 - 34, y - 14); g.lineTo(w / 2 - 20, y - 14); g.lineTo(w / 2 - 2, y - 30); g.lineTo(w / 2 - 2, y + 30); g.lineTo(w / 2 - 20, y + 14); g.lineTo(w / 2 - 34, y + 14); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(w / 2 + 14, y - 16); g.lineTo(w / 2 + 44, y + 16); g.moveTo(w / 2 + 44, y - 16); g.lineTo(w / 2 + 14, y + 16); g.stroke(); },
};
export function fishGlyph(g, x, y, s = 1, col = '#E8AA50', flip = false) {
  g.save(); g.translate(x, y); g.scale(s, flip ? -s : s); g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, 26, 14, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(-22, 0); g.lineTo(-40, -12); g.lineTo(-40, 12); g.closePath(); g.fill(); g.fillStyle = '#1A1A1A'; g.beginPath(); g.arc(14, -3, 2.6, 0, 7); g.fill(); g.restore();
}
