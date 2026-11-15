module.exports = () => {
  const prop = (id, kind, extra = {}) => ({ id, kind, vesselId: kind === 'tugboat' ? 'tug_utama' : 'kargo_utama',
    x: 0, y: 0, z: 0, yaw: 0, scale: kind === 'tugboat' ? .7 : 1.3,
    color: kind === 'tugboat' ? '#c9762c' : '#26495f', text: '', parts: [], pattern: 'none', ...extra })
  const shot = (start, end, set, subject, extra = {}) => ({ start, end, set, subject, actors: [], crowds: [], fx: [], kicks: [],
    arrows: [], labels: [], changes: [], light: 'day', framing: 'wide', move: 'hold', view: 'normal', viewAt: start,
    angle: 35, over: '', roll: 0, punch: false, transition: 'cut', activity: 'empty', chat: null, tows: [], ...extra })
  const change = target => ({ target, start: 0, end: 4, ease: 'smooth', fromScale: 1, toScale: 1, fromHeight: 1, toHeight: 1,
    fromLift: 0, toLift: 0, fromTilt: 0, toTilt: 0, fromX: 0, toX: 0, fromZ: 0, toZ: 3 })
  return { title: 'Si kecil menarik kapal kontainer', duration: 12, cast: [], sets: [
    { id: 'tow', setting: 'ocean', region: 'modern', scenery: false, props: [prop('cargo', 'cargoship'), prop('tug', 'tugboat', { z: 36 })] },
    { id: 'tug_detail', setting: 'ocean', region: 'modern', scenery: false, props: [prop('tug_close', 'tugboat', { color: '#777777', scale: 2 })] },
    { id: 'cargo_detail', setting: 'ocean', region: 'modern', scenery: false, props: [prop('cargo_close', 'cargoship', { color: '#ff0000', scale: .5 })] }
  ], shots: [
    shot(0, 4, 'tow', 'cargo', { angle: 30, changes: [change('cargo'), change('tug')], tows: [
      { from: 'tug', to: 'cargo', fromAnchor: 'stern', toAnchor: 'bow', start: 0, end: 4, slack: .25 }
    ], reason: 'Perbandingan ukuran dan tali lentur: kapal bergerak bersama.' }),
    shot(4, 7, 'tug_detail', 'tug_close', { framing: 'full', angle: 140, reason: 'Kabin, ban bumper dan winch di dek belakang tugboat.' }),
    shot(7, 10, 'cargo_detail', 'cargo_close', { angle: 35, reason: 'Haluan meruncing, kontainer beralur dan anjungan di buritan.' }),
    shot(10, 12, 'cargo_detail', 'cargo_close', { framing: 'closeup', view: 'cutaway', viewAt: 10, angle: 75, reason: 'Lambung berpenampang tetap dapat dibuka untuk memperlihatkan bagian dalam.' })
  ] }
}
