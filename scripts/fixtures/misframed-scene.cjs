// Reproduces two uncompensated group pivots without depending on a user's project.
module.exports = function misframedScene() {
  const scene = require('./cutout-scene.cjs')(18, 1000, 1777.778)
  const camera = scene.layers[0], object = scene.layers[2]
  camera.transform.anchorX = 500; camera.transform.anchorY = 860
  camera.tracks.push({ property: 'x', keys: [{ time: 0, value: 0, easing: 'smooth' }, { time: 18, value: 6, easing: 'smooth' }] })
  const { x, y } = object.transform
  object.transform.x = 0; object.transform.y = 0
  object.transform.anchorX = x; object.transform.anchorY = y
  for (const child of scene.layers.filter(l => l.parentId === object.id)) { child.transform.x += x; child.transform.y += y }
  return scene
}
