// Mirrors the staged protocol without contacting an AI provider.
module.exports = function motionPlan(request, sceneFactory = require('./cutout-scene.cjs')) {
  const context = JSON.parse(request.prompt)
  const scene = sceneFactory(context.duration, context.width, context.height)
  if (request.name === 'motion_scene_outline') return {
    title: scene.title, background: scene.background, palette: ['#a6d9e8', '#896448', '#86b859'],
    visualDesign: 'Original rounded educational vectors with coherent sky, soil and leaf colors; detailed compound parts where appropriate.',
    composition: 'A tree above a cross-section of soil, rooted at the shared world origin.',
    layers: scene.layers.map(({ id, name, parentId }) => ({ id, name, parentId, description: 'Simple geometry with motion following the narration cues.' }))
  }
  if (request.name === 'motion_scene_layers') return {
    layers: context.requestedLayers.map(({ id }) => scene.layers.find(layer => layer.id === id))
  }
  throw Error('Unexpected motion planning request: ' + request.name)
}
