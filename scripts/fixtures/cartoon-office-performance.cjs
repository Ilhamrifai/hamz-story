// Original synthetic scene for exercising performance, unrelated to the reference video's story or product.
module.exports = () => {
  const actor = (id, x, z, extra = {}) => ({ id, x, z, toX: x, toZ: z, moveStart: 0, moveEnd: 9,
    facing: 0, mode: 'stand', tilt: 0, hold: 'none', faces: [{ at: 0, expr: 'calm' }], outfit: 'same', actions: [], ...extra })
  const action = (start, end, name, target = '') => ({ start, end, action: name, target })
  const shot = (start, end, set, subject, actors, extra = {}) => ({ start, end, set, subject, actors,
    framing: 'medium', move: 'hold', angle: 0, light: 'golden', transition: 'cut', over: '',
    crowds: [], fx: [], kicks: [], changes: [], labels: [], arrows: [], ...extra })
  return {
    title: 'Satu laporan, tiga peran', duration: 9,
    cast: [
      { id: 'nara', name: 'Nara', figure: 'round', face: 124, skin: '#fbf8f2', build: 'slim', hat: 'spiky', hatColor: '#241726', jacket: '#d5a032', pants: '#273342', boots: '#241726', outfit: 'batik', cloth: 'batik', clothColor: '#72452b', lanyard: true },
      { id: 'rio', name: 'Rio', figure: 'round', face: 541, skin: '#fbf8f2', build: 'adult', hat: 'hair', hatColor: '#241726', jacket: '#3e6eaf', pants: '#273342', boots: '#241726', outfit: 'shirt', cloth: 'stripes', clothColor: '#d6e0f0', lanyard: true, glasses: true },
      { id: 'maya', name: 'Bu Maya', figure: 'round', face: 736, skin: '#fbf8f2', build: 'adult', hat: 'bun', hatColor: '#241726', jacket: '#503152', pants: '#273342', boots: '#241726', outfit: 'suit', cloth: 'none', clothColor: '#d8b753', lanyard: false }
    ],
    sets: [
      { id: 'lobby', setting: 'lobby', region: 'modern', scenery: true, props: [] },
      { id: 'meeting', setting: 'meeting', region: 'modern', scenery: true, props: [
        { id: 'report', kind: 'sign', x: -2.2, z: -1.5, y: 0, scale: 1, color: '#e8b13a', text: 'LAPORAN SIAP', yaw: 0 }
      ] },
      { id: 'office', setting: 'office', region: 'modern', scenery: true, props: [] }
    ],
    shots: [
      shot(0, 3, 'lobby', 'nara', [
        actor('nara', -1.8, 0, { toX: 0, moveStart: 0.1, moveEnd: 1.7, role: 'lead', actions: [action(.1, 1.7, 'walk'), action(1.8, 2.6, 'point', 'rio')], faces: [{ at: 0, expr: 'calm' }, { at: 1.8, expr: 'oh' }] }),
        actor('rio', 1.8, -.6, { role: 'support', lookAt: 'nara', actions: [action(0, 2.3, 'listen', 'nara'), action(2.3, 3, 'nod', 'nara')] })
      ], { framing: 'full', activity: 'busy', reason: 'Nara datang, berhenti, lalu menyapa Rio.' }),
      shot(3, 6, 'meeting', 'maya', [
        actor('maya', 1.1, 0, { role: 'lead', actions: [action(3.05, 4.15, 'talk', 'nara'), action(4.25, 5, 'point', 'report'), action(5.1, 6, 'listen', 'nara')] }),
        actor('nara', -1.2, -.8, { role: 'support', lookAt: 'maya', actions: [action(3, 4.8, 'listen', 'maya'), action(4.8, 5.15, 'nod', 'maya'), action(5.2, 5.95, 'talk', 'maya')], faces: [{ at: 3, expr: 'calm' }, { at: 4.8, expr: 'smile_closed' }] }),
        actor('rio', 2.7, -4.6, { mode: 'sit', hold: 'laptop', role: 'support', actions: [action(3, 5.9, 'type', 'report')] })
      ], { activity: 'quiet', reason: 'Penyaji berbicara, rekan mendengarkan dan mengetik.' }),
      shot(6, 9, 'office', 'nara', [
        actor('nara', 0, 0, { role: 'lead', actions: [action(6.1, 7.1, 'talk', 'rio'), action(7.1, 7.7, 'listen', 'rio'), action(7.8, 8.85, 'shake', 'rio')], faces: [{ at: 6, expr: 'calm' }, { at: 7.8, expr: 'worried' }] }),
        actor('rio', 1.8, -.8, { role: 'support', lookAt: 'nara', hold: 'phone', actions: [action(6, 7.1, 'listen', 'nara'), action(7.15, 7.75, 'talk', 'nara')] })
      ], { framing: 'medium', activity: 'busy', reason: 'Reaksi utama tetap jelas saat rekan kantor lewat di belakang.' })
    ]
  }
}
