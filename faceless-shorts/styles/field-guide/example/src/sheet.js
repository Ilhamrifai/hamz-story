// The Field Guide style sheet: every picture is drawn by the style's own engine (the example film's shots, rendered
// at fixed times) and its own overlay kit. node tools/capture.mjs stylesheet ../style-sheet.png
import { ctx, setCtx } from './core/lib.js';
import { startBoard, panel, frame, small, swatches, rules } from './core/board.js';
import { makeEngine } from './core/engine.js';
import { T, loadTiming } from './core/timing.js';
import { buildCaptions, drawCaption, captionText } from './core/captions.js';
import { chip, arrowLabel, meter, tag, pill, titleCard, quoteCard, ICONS } from './core/hud.js';
import { buildShots } from './shots.js';

window.OP = { ready: false };
try {
  await document.fonts.load('800 40px Figtree'); await document.fonts.load('900 40px Figtree'); await document.fonts.load('italic 700 40px "Playfair Display"');
  const script = await (await fetch('script.json', { cache: 'no-store' })).json();
  await loadTiming(); buildCaptions(script);
  const GL = document.getElementById('gl'); const E = makeEngine(GL, { w: 1080, h: 1920, samples: 0 });
  const { shots } = buildShots(E, GL); shots.sort((a, b) => a.at - b.at);
  const at = (t) => { let i = shots.length - 1; while (i > 0 && shots[i].at > t) i--; const sh = shots[i], end = i < shots.length - 1 ? shots[i + 1].at : T.dur; return [sh, end]; };
  const film = (t) => () => { const [sh, end] = at(t); const blit = () => ctx.drawImage(GL, 0, 0, 1080, 1920); ctx.save(); sh.draw(t - sh.at, end - sh.at, t, blit); ctx.restore(); drawCaption(t, sh.noCaption); };

  const B = startBoard(document.getElementById('cv'), { title: 'FIELD GUIDE 3D: VIDEO STYLE SHEET', bg: '#151817', line: '#34403C', head: '#F4ECDD', accent: '#F7BF5F', font: 'Figtree' });

  // 1 · the look: five frames from the example film
  let b = panel(20, 80, 1180, 560, 1, 'THE LOOK: ONE POND, FILMED FROM EVERYWHERE');
  [[1.2, 'ABOVE: THE MIRROR'], [7.4, 'SPLIT: THE WATERLINE'], [21.0, 'UNDER: SNELL\'S WINDOW'], [52.4, 'SPLIT: DOCK SHADOWS'], [70.6, 'THE SAVE-IT CARD']].forEach(([t, name], i) => {
    const x = b.x + i * 228; frame(x, b.y, 218, film(t)); small(name, x + 109, b.y + 412, 'center', 13, '#B9C2BE');
  });
  small('LENS ON THE WATERLINE · SAND FLOOR WITH SAW-TOOTH DOCK SHADOWS · WEEDS LEFT, DOCK RIGHT · GOLDEN HOUR', b.x + b.w / 2, b.y + 448, 'center', 14, '#8E9A95');

  // 2 · the overlay kit
  b = panel(1210, 80, 690, 560, 2, 'OVERLAY KIT');
  B.save(); B.beginPath(); B.roundRect(b.x, b.y, b.w, b.h - 6, 12); B.clip();
  const gr = B.createLinearGradient(0, b.y, 0, b.y + b.h); gr.addColorStop(0, '#3E5A3C'); gr.addColorStop(0.18, '#3E5A3C'); gr.addColorStop(0.19, '#2B6A62'); gr.addColorStop(1, '#173E3D'); B.fillStyle = gr; B.fillRect(b.x, b.y, b.w, b.h);
  const put = (x, y, s, fn) => { setCtx(B); B.save(); B.translate(x, y); B.scale(s, s); B.translate(-540, 0); fn(); B.restore(); };
  put(b.x + 165, b.y - 46, 0.34, () => chip('BALANCED', { tone: 'blue', icon: ICONS.float, t: 0.3, y: 282 }));
  put(b.x + 490, b.y - 46, 0.34, () => chip('STRIKE', { tone: 'amber', icon: ICONS.under, t: 0.3, y: 282 }));
  put(b.x + 165, b.y + 24, 0.34, () => chip('TOO LOUD', { tone: 'salmon', icon: ICONS.boot, t: 0.3, y: 282 }));
  put(b.x + 490, b.y + 24, 0.34, () => chip('FISH ON', { tone: 'lime', icon: ICONS.rings, t: 0.3, y: 282 }));
  put(b.x + 327, b.y + 118, 0.42, () => meter({ label: 'Fish feels', value: '40 g', frac: 0.82, tone: 'salmon', y: 232 }));
  put(b.x + 327, b.y + 200, 0.42, () => meter({ label: 'Fish feels', value: '0.3 g', frac: 0.1, tone: 'lime', y: 232 }));
  put(b.x + 110, b.y + 268, 0.45, () => { arrowLabel(470, 110, 'FLOAT', { dir: 'up', tone: 'blue' }); arrowLabel(470, 230, 'WEIGHTS'); arrowLabel(470, 330, 'BAIT', { len: 56 }); });
  put(b.x + 470, b.y + 320, 0.5, () => { tag(540, 100, 'just the tip', { to: [400, 40] }); pill('370+ YEARS', { y: 240 }); });
  B.restore(); setCtx(B);
  small('CHIP · METER · ARROW LABEL · TAG · PILL — ALL FADE IN FROM A SOFT BLUR', b.x + b.w / 2, b.y + b.h + 4, 'center', 12, '#8E9A95');

  // 3 · type
  b = panel(20, 660, 700, 400, 3, 'TYPE + KARAOKE CAPTIONS');
  B.save(); B.beginPath(); B.roundRect(b.x, b.y, b.w, b.h - 4, 12); B.clip(); B.fillStyle = '#20403C'; B.fillRect(b.x, b.y, b.w, b.h);
  put(b.x + b.w / 2, b.y - 110, 0.45, () => titleCard({ kicker: 'THE POND SERIES', l1: 'Why Fish Always', l2: 'Know You\'re There', y: 300 }));
  put(b.x + b.w / 2, b.y - 492, 0.6, () => captionText('Most beginners *strike', 2, 540, 1278));
  put(b.x + b.w / 2, b.y - 265, 0.45, () => quoteCard({ year: '1653 · IZAAK WALTON', text: '“Study to be *quiet.”', y: 1000, size: 70 }));
  B.restore(); setCtx(B);
  small('SAID = WHITE · NOT YET = DIM · KEY WORD = AMBER · TITLES IN PLAYFAIR ITALIC', b.x + b.w / 2, b.y + b.h + 2, 'center', 12, '#8E9A95');

  // 4 · palette
  b = panel(730, 660, 560, 400, 4, 'PALETTE');
  const y1 = swatches({ x: b.x, y: b.y, w: b.w }, [['amber', '#F7BF5F'], ['ice', '#A9D3FF'], ['salmon', '#F2876F'], ['lime', '#C9EE6B'], ['cream', '#F4ECDD']]);
  swatches({ x: b.x, y: y1 - 10, w: b.w }, [['teal', '#2A6C66'], ['deep', '#163C3D'], ['sand', '#DCCFAE'], ['reed', '#8E8A43'], ['glass', '#161516']]);

  // 5 · rules
  b = panel(1300, 660, 600, 400, 5, 'RULES');
  rules(b, ['ONE POND, BUILT ONCE, FILMED FROM EVERYWHERE', 'LENS ON THE WATERLINE FOR "DOWN THERE"', 'ONE STATUS CHIP AT A TIME, ON ITS WORD', 'NUMBERS LIVE IN A METER, NOT A CAPTION', 'CALM: SLOW PUSH-INS, NO SHAKES, NO FLASHES', 'END ON A SAVE-IT CARD, THEN LOOP'], b.y + 26, 15, 52);
  window.OP.ready = true;
} catch (e) { window.OP.bootError = String(e && e.stack || e); console.error(e); }
