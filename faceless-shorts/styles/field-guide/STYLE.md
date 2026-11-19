# Field Guide 3D: calm outdoor know-how explainers, 9:16

Quiet, premium, "nature documentary meets a good app". One 3D place (a pond at golden hour) built once and filmed
from everywhere: above the mirror-still water, with the lens split exactly on the waterline (sky and bank on top, teal
water, weeds and a sandy floor with saw-tooth dock shadows below), and from under the water looking up through Snell's
window. Dark-glass overlays explain what you're looking at: a status chip at the top, glowing arrow labels, a live meter,
an italic title card, a quote card, and a "save it" recap card that lights up row by row. Karaoke captions low-centre.
Example: `example/` = **WHY FISH ALWAYS KNOW YOU'RE THERE** (~75-80 s, 13 shots). Sheet: `style-sheet.png`.

Topics: fishing and outdoor skills, how animals sense the world, water and weather know-how: anything where "what's
happening down there" is the hook. Original scripts only: take this format, never another creator's script or shots.

## 1. The look (from the sheet: don't break it)
- **One world.** Build the pond once (`pond(E)`), place props, then every shot is a camera move through that same place.
  Never cut to a different "set" for a sentence; move the camera (above → waterline → under) instead.
- **The waterline shot is the signature.** `look.split = true` puts the lens exactly at y = 0: waterline ~22 % from the
  top, the float sitting on it, the line running down to the hook near mid-frame, the fish beside the bait, weeds left,
  dock posts right, the floor's saw-tooth shadows below. Call `waterline(ctx, cam)` after `blit()` for the meniscus.
- **Light:** low warm sun from the back-right (`sun: [10, 16, -8]`), lilac-blue sky, golden grass, dark leafy tree
  masses. Under water: teal near the top fading darker with depth, red absorbed first (all automatic in `engine.js`).
- **Camera is calm:** slow push-ins and drifts, gentle orbits, a dive from above to the waterline. No shakes, no whip
  pans, no flashes. Depth of field on every shot (shallow on close-ups).
- **People are small and faceless** (`angler()`): chunky low-poly, straw hat. The water and the fish are the stars.
- **Palette:** amber `#F7BF5F` (what matters, key words) · ice blue `#A9D3FF` (calm / OK states) · salmon `#F2876F`
  (warning, too much) · lime `#C9EE6B` (small / safe) · cream `#F4ECDD` (quotes) · glass `rgba(22,21,22,0.74)` panels.
- **Type:** Figtree (800 captions, 900 chips) + Playfair Display Italic (titles, quotes). Both OFL, in `fonts/`.

## 2. Format
- **1080x1920, 30 fps, 45-80 s** (longer than the punchy styles: it's a calm explainer). Lead 0.4 s, outro 1.4 s.
- **Story shape:** a hook that states the surprising thing ("That fish already knows you're here") → the title card on
  the waterline shot → the rule of three ("three alarms") → each part gets its own chip + one clear picture + one number in
  a meter or label → a quote from history (quote card + "370+ YEARS" pill) → the save-it card → a last line that loops to
  the first.
- **One line = one cut or one beat**, a sentence may span 2-3 lines; the voice reads each sentence in one pass.
- **Narration:** calm, friendly, a little dry. Kokoro `am_michael` x1.0 (or `bm_george` for a documentary feel). Numbers
  spelled as said. Music `"pond"` (slow warm pad + soft plucks) plus a quiet water-and-birds bed (automatic).

## 3. Captions (karaoke)
`{ "text": "Most beginners strike and miss.", "caps": "Most beginners *strike | and *miss." }`
- `|` = next phrase (1-5 words), `*` = amber key word (0-2 per phrase). Phrases sit at y 1278, Figtree 800 56 px.
- Words not said yet are dim; each lights white (or amber) the moment it's spoken (word times from `words.json`).
- Use the SAME words as `text`. Digits are fine when the word count matches (`ninety-seven` → `97`); a caption word
  standing for several spoken words says how many: `*1653{2}` = "sixteen fifty-three".
- Shots with a full-screen card set `noCaption: true` (the recap card reads by itself).

## 4. Engine map (`example/src/`)
| file | gives you |
|---|---|
| `core/engine.js` | `makeEngine` (neutral tone curve, soft shadows, bloom, depth of field, warm film grade), `camera(fov)`, `MEDIUM` (water level, water/air fog colours and density: change per shot, restore after), `medium(root)` / `mediumMaterial(m)` (put anything you add into the two-medium world) |
| `core/pond.js` | `pond(E, { sun, clearings })` → `{ scene, sun, sunDir, water, dock, rocks, add(...objs) }`; `groundY(x, z)` (negative = lake floor), `LAKE`, `forest(scene, [[x, z, h]])`, `rock()`, `horizonY(cam)`, `waterline(ctx, cam)`; `water.ring(x, z, t0, amp)` / `clearRings()` (ripple rings), `water.snell(at)` (refresh Snell's window from a point: pass `before: () => P.water.snell(cam.position)` to `shoot`) |
| `core/tackle.js` | `bobber()`, `pencil()`, `quill()` (origin = waterline point), `rig(scene, { float, depth })` → `.update({ at, tilt, hookAt, t, wiggle })`, `new Line(r).set(points)` / `.sag(a, b, s)`, `hook()`, `shot()`, `rod()` |
| `core/fish.js` | `new Fish({ len, look: sunfish│perch│minnow, seed })` → `.at(x, y, z, yaw, pitch)`, `.swim(t, { speed, amp, turn, nibble })`, `.glowLine(k, t)` (the lateral line), `.mouth()` |
| `core/angler.js` | `angler({ shirt, vest, pants, hat })` → `.at(x, y, z, yaw)`, `.pose({ t, crouch, lift, reel, walk, stomp })`, `.rodTip()` |
| `core/hud.js` | `chip`, `arrowLabel`, `label`, `tag`, `meter`, `titleCard`, `quoteCard`, `pill`, `recap`, `endCard`, `blitBlur`, `life(t, t0, t1)`, `ICONS.*` (float, rings, under, window, mirror, lateral, boot, shadow, crouch, quiet) |
| `core/captions.js` | karaoke captions, `captionWords(words, at)`, `captionText('Most *strike', lit)` |

Positions: water level y 0, float at `BOB` (0.3, 0, -6.2), hook 0.8 m under it, lake floor about -2.2 m in the middle,
dock x 1.05..3.05 from the far bank (z -12.8) to z -1.2, weeds on the left, the angler on the far-left bank (`ANG`), facing
the float (`YAW`, `TOW` = unit vector from the angler toward the float, `SHORE` = his water's edge).

## 5. Shot anatomy (see `example/src/shots.js`)
Everything is built once at the top. `idle(t, o)` poses the whole pond for film time t (float bobbing, fish hovering by
the bait, pals circling, angler holding the rod, the line from rod tip to float); a shot overrides what it needs
(`fx, fy, yaw, nibble, dip, crouch, stomp, line`). Then `shoot(from, to, lookAt, lookAt2, k, look)` moves the camera
(`look.split` pins the lens to the waterline; `look.before` runs after the camera is placed, e.g. Snell's window), renders,
then `blit()` and the 2D overlay. Every overlay uses `life(t, startWord, endTime)` so it fades in and out on the words.
`project(vec3)` gives screen coordinates of a 3D point for tags and leader lines.

## 6. Sound cues (`tools/mix.py`, numpy only)
`whoosh` (camera moves to a new place) · `plop` (float bob, a drop) · `ripple` · `splash` (the bite) · `chime` (a chip
appears) · `shimmer` (a reveal) · `tick` (a recap row lights) · `page` (a card) · `thump` (boots) · `swish` (a fish
darts) · `flap` (a bird, `dur`). Keep them soft: the voice and the water carry the film.

## 7. QA pitfalls
- **Snell's window** is computed for the camera's own position: keep the camera close under the subject so the circle
  it shows is the subject's. Never park a camera under the dock or inside the terrain (check `groundY` under it).
- **Long shadows:** a low sun makes the trees shade the whole lake; keep the sun high enough that the dock's saw-tooth
  shadow lands on the floor in front of the split camera.
- The float, line and hook come from `rig.update`: set the float's place there, never move the meshes by hand.
- Captions sit at y 1278: keep fish, tags and meters out of y 1220-1340 at the moments they're on screen.
- A camera exactly at the surface hides the water mesh: for above-water shots keep `y > 0.05`, for split shots use
  `look.split`, never in between for more than a frame.
- Rendering speed: with a graphics card ≈ 0.3 s/frame. Without one: `SOFTWARE_GL=1 QS='&res=0.6&aa=0&shadow=1024'
  FPS=24` (≈ 3 s/frame; Snell's-window shots are slower, they render the world six more times per frame).
