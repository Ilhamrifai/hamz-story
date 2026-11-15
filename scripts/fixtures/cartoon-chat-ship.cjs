// Original demonstrator: a readable chat, a character reaction and a separate naval object insert.
module.exports = () => {
  const plan = require('./cartoon-office-performance.cjs')()
  plan.title = 'Pesan masuk dan contoh kapal'; plan.duration = 12
  const nara = { ...plan.shots[0].actors[0], x: 0, z: 0, toX: 0, toZ: 0, mode: 'stand', hold: 'phone',
    moveStart: 0, moveEnd: 12, actions: [], faces: [{ at: 0, expr: 'calm' }, { at: 1, expr: 'oh' }] }
  plan.shots[0] = { ...plan.shots[0], start: 0, end: 5, actors: [nara], activity: 'quiet', framing: 'medium',
    chat: { title: 'Bu Maya', start: .2, end: 5, mode: 'phone', position: 'center', messages: [
      { sender: 'Bu Maya', side: 'incoming', text: 'Laporan sudah selesai?', typingAt: .4, at: 1 },
      { sender: 'Nara', side: 'outgoing', text: 'Sebentar lagi, Bu.', typingAt: 2.3, at: 3 }
    ] }, reason: 'Pesan masuk, waktu membaca, lalu balasan.' }
  plan.shots[1] = { ...plan.shots[1], start: 5, end: 8, subject: 'nara', actors: [{ ...nara, faces: [{ at: 5, expr: 'worry' }, { at: 6.8, expr: 'calm' }] }],
    activity: 'quiet', chat: null, labels: [], reason: 'Reaksi setelah membaca pesan, tanpa panel yang menutup wajah.' }
  plan.sets[2] = { id: 'sea', setting: 'ocean', region: 'modern', scenery: true, props: [
    { id: 'escort', kind: 'warship', x: 0, y: 0, z: 0, yaw: 0, scale: .65, color: '#798895', text: '', parts: [] }
  ] }
  plan.shots[2] = { ...plan.shots[2], start: 8, end: 12, set: 'sea', subject: 'escort', actors: [], crowds: [], activity: 'empty',
    angle: 25, framing: 'wide', move: 'hold', view: 'normal', chat: null, light: 'day', labels: [],
    reason: 'Insert objek kapal: siluet lambung, anjungan dan radar terbaca tanpa orang kantor.' }
  return plan
}
