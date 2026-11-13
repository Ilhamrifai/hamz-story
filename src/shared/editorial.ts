/**
 * "Motion graphic editorial": kinetic typography explainers. The creative rules are adapted from the Motion Graphics
 * by Nalarka guide; timing, audio mixing and export stay with the app's own narration and editor.
 */
export const EDITORIAL_MAX_SECONDS = 60
export const EDITORIAL_MAX_WORDS = 140

/** Bundled so generated type never falls back to whatever fonts this computer happens to have. */
export const EDITORIAL_FONTS = [
  { family: 'Archivo Black', weight: '400', file: 'ArchivoBlack-Regular.ttf' },
  { family: 'Anton', weight: '400', file: 'Anton-Regular.ttf' },
  { family: 'Poppins', weight: '800', file: 'Poppins-ExtraBold.ttf' },
  { family: 'Poppins', weight: '600', file: 'Poppins-SemiBold.ttf' },
  { family: 'Poppins', weight: '500', file: 'Poppins-Medium.ttf' }
] as const

export const EDITORIAL_DIRECTION = 'Original modern editorial motion design: off-white or light grey paper, bold black typography with a strict hierarchy and one bright accent (yellow by default) kept in a single color family across the project. Big expressive type, asymmetric composition, deliberate empty space and overlapping layers. Shadows, depth, masks and scale are controlled. Never a slideshow. No copied creator identity or branding.'

export const EDITORIAL_SCRIPT_RULES = [
  'Write a short explainer whose entire narration fits one video of at most 60 seconds. Length follows what the topic needs; a simple topic stays short, and sentences are never added just to fill time.',
  `Never exceed ${EDITORIAL_MAX_WORDS} spoken words in total, because the voice is never sped up or cut later.`,
  'Structure: a hook within the first 3 seconds, then 2 or 3 core points, then a closing line that sticks. Use short spoken sentences that can each become on-screen text.',
  'Write numbers, abbreviations and foreign terms the way they should be read aloud by text-to-speech. Do not invent facts; when a claim needs data and none is supplied, use a safe general statement. Do not end with a long subscription pitch; the only closing call is the short follow invitation the track rules describe.'
].join('\n')

export const EDITORIAL_CRAFT_RULES = [
  'Typography tells the story; it is not a subtitle. Show short phrases of at most about 6 words at a time and highlight only the key word. Never show a whole paragraph. Keep spelling and meaning exactly as in the narration, with a clear hierarchy of headline, keyword, supporting text and small label. No random capitalization or decorative fonts.',
  'Motion answers the voice: bring each phrase in as it is spoken using narrationCues, emphasize keywords with scale, color, weight, position or movement, leave a short visual pause where the viewer needs to take something in, and match the pace of the speaker. Calmer, more readable motion for important explanations. Effects never pull attention away from the information.',
  'Give each phrase its own visual idea while the section stays one unified piece. Do not repeat the same fade or slide. Vary masks, staggered words, controlled overshoot, tracking, text passing behind objects, clipping and layering according to the meaning.',
  'Build visuals from geometric shapes, vector icons, diagrams, large numbers and lines, integrated with the type. Do not imply they are photographs. Important elements keep subtle secondary motion unless a pause is deliberate; use parallax layers and controlled camera scale. Never let elements collide awkwardly or cut off an important object.',
  'Use professional easing (acceleration, deceleration, anticipation, overshoot, settling), never constant speed. Connect phrases with purposeful transitions such as match cuts, directional wipes, mask reveals, shape or scale transitions, type-driven transitions or an element carried across. No excessive glitch, random spins, flashes or transitions that hide the explanation; all of them fit inside the given duration.',
  'If reference frames are supplied, take their principles only (palette, type hierarchy, layering, rhythm, depth). Never copy scenes one by one, reuse their compositions or text positions, or imitate their animation order.',
  'The first frame already shows a strong composition and the last frame still holds a clear closing visual, never an empty screen.'
].join('\n')

export const EDITORIAL_KIT_RULES = [
  'A helper object `kit` already exists in scope (an allowed exception to the no-library rule); do not define it again. Prefer it over hand-written equivalents to keep the code short:',
  'kit.colors {paper, ink, grey, accent}; kit.bg(color) fills the frame; kit.seg(a, b) is eased-free progress 0..1 of t between seconds a and b; kit.ease.out/inOut/expo/back/settle(p); kit.lerp(a, b, p);',
  'kit.text(str, x, y, {size, font, color, align, baseline, tracking, maxWidth}) draws text shrunk to fit maxWidth and returns {width, size}; font is one of "display", "condensed", "bold", "semi", "medium";',
  'kit.words(str, x, y, {size, font, color, align, start, stagger, dur, maxWidth, lineHeight, accent, accentColor}) reveals words one by one from behind a mask starting at second start, wraps at word boundaries, puts an animated highlight behind any word listed in the accent array, and returns {height, lines};',
  'kit.wipe(x, y, width, height, color, p, dir) draws a block growing by progress p in direction "right", "left", "up" or "down"; kit.mask(x, y, width, height, drawFn) clips drawFn to a rectangle; kit.shadow(color, blur, offsetY) sets a soft shadow; kit.noShadow().',
  'These fonts are already loaded: "Archivo Black", "Anton", and "Poppins" at weights 500, 600 and 800. Use no others.'
].join('\n')

/** Runs inside the render sandbox before the generated body; written as plain JavaScript because it ships as a string. */
const KIT = `const kit=(()=>{
const FONTS={display:'"Archivo Black"',condensed:'Anton',bold:'800 _ Poppins',semi:'600 _ Poppins',medium:'500 _ Poppins'};
const colors={paper:'#F6F5F0',ink:'#111111',grey:'#6B6B6B',accent:'#FFD400'};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,p)=>a+(b-a)*p;
const seg=(a,b)=>b<=a?(t>=a?1:0):clamp((t-a)/(b-a));
const ease={out:p=>1-Math.pow(1-p,3),inOut:p=>p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2,expo:p=>p>=1?1:1-Math.pow(2,-10*p),
back:p=>{const c=1.70158;return 1+(c+1)*Math.pow(p-1,3)+c*Math.pow(p-1,2)},settle:p=>p>=1?1:1-Math.pow(2,-9*p)*Math.cos(p*8)};
const fontOf=(name,size)=>{const f=FONTS[name]||FONTS.display;return f.includes('_')?f.replace('_',size+'px'):size+'px '+f};
const bg=c=>{ctx.fillStyle=c||colors.paper;ctx.fillRect(0,0,w,h)};
const text=(s,x,y,o={})=>{s=String(s);const name=o.font||'display';let size=o.size||Math.min(w,h)*.08;const max=o.maxWidth||w*.88;ctx.save();
ctx.textAlign=o.align||'left';ctx.textBaseline=o.baseline||'alphabetic';ctx.letterSpacing=(o.tracking||0)+'px';ctx.font=fontOf(name,size);
const m=ctx.measureText(s).width;if(m>max){size=size*max/m;ctx.font=fontOf(name,size)}
ctx.fillStyle=o.color||colors.ink;ctx.fillText(s,x,y);const width=ctx.measureText(s).width;ctx.restore();return{width,size}};
const words=(s,x,y,o={})=>{const name=o.font||'display',size=o.size||Math.min(w,h)*.08,max=o.maxWidth||w*.88,lh=(o.lineHeight||1.14)*size,align=o.align||'left';
const start=o.start||0,stagger=o.stagger==null?.08:o.stagger,dur=o.dur||.45,accent=(o.accent||[]).map(a=>String(a).toLowerCase());
ctx.save();ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.font=fontOf(name,size);const space=ctx.measureText(' ').width;
const lines=[[]];let used=0;for(const word of String(s).split(/\\s+/).filter(Boolean)){let fw=ctx.measureText(word).width;let fs=size;
if(fw>max){fs=size*max/fw;fw=max}if(used&&used+space+fw>max){lines.push([]);used=0}
lines[lines.length-1].push({word,fw,fs});used+=(used?space:0)+fw}
let index=0;lines.forEach((line,li)=>{const total=line.reduce((n,i)=>n+i.fw,0)+space*(line.length-1);
let cx=align==='center'?x-total/2:align==='right'?x-total:x;const by=y+li*lh;
for(const item of line){const p=ease.expo(seg(start+index*stagger,start+index*stagger+dur));index++;
const key=accent.includes(item.word.toLowerCase().replace(/[^\\p{L}\\p{N}]/gu,''));
if(key&&p>0){ctx.fillStyle=o.accentColor||colors.accent;ctx.fillRect(cx-size*.08,by-size*.92,(item.fw+size*.16)*ease.inOut(seg(start+index*stagger,start+index*stagger+dur*1.2)),size*1.12)}
if(p>0){ctx.save();ctx.beginPath();ctx.rect(cx-size*.1,by-size*1.05,item.fw+size*.2,size*1.4);ctx.clip();ctx.font=fontOf(name,item.fs);ctx.fillStyle=o.color||colors.ink;ctx.fillText(item.word,cx,by+(1-p)*size*1.3);ctx.restore()}
cx+=item.fw+space}});ctx.restore();return{height:lines.length*lh,lines:lines.length}};
const wipe=(x,y,bw,bh,c,p,dir='right')=>{p=clamp(p);ctx.fillStyle=c||colors.accent;
if(dir==='left')ctx.fillRect(x+bw*(1-p),y,bw*p,bh);else if(dir==='up')ctx.fillRect(x,y+bh*(1-p),bw,bh*p);else if(dir==='down')ctx.fillRect(x,y,bw,bh*p);else ctx.fillRect(x,y,bw*p,bh)};
const mask=(x,y,bw,bh,fn)=>{ctx.save();ctx.beginPath();ctx.rect(x,y,bw,bh);ctx.clip();fn();ctx.restore()};
const shadow=(c,b,oy)=>{ctx.shadowColor=c||'rgba(0,0,0,.18)';ctx.shadowBlur=b==null?30:b;ctx.shadowOffsetY=oy==null?12:oy};
const noShadow=()=>{ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0};
return{colors,clamp,lerp,seg,ease,bg,text,words,wipe,mask,shadow,noShadow}})();`

/** The body an editorial render was made from, or null when the code was not wrapped by editorialCode. */
export function editorialBody(code: string): string | null {
  return code.startsWith(`${KIT}\n{\n`) && code.endsWith('\n}') ? code.slice(KIT.length + 3, -2) : null
}

/** The block scope lets generated code name its own locals freely without breaking the kit. */

export function editorialCode(body: string): string {
  return `${KIT}\n{\n${body}\n}`
}
