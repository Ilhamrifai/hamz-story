import * as THREE from 'three'
import { cartoonTowAt } from '@shared/cartoonTow'
import type { CartoonPlan, CartoonShot } from '@shared/cartoon'

/** One reusable tube per link: updating positions avoids rebuilding GPU resources on every export frame. */
export class TowLines {
  private lines: THREE.Mesh[] = []
  private material = new THREE.MeshLambertMaterial({ color: '#786043' })

  constructor(private scene: THREE.Scene, private plan: CartoonPlan) {}

  pose(shot: CartoonShot, t: number): void {
    this.lines.forEach((line) => { line.visible = false })
    for (const [index, link] of (shot.tows ?? []).entries()) {
      const points = cartoonTowAt(this.plan, shot, link, t)
      if (!points) continue
      let mesh = this.lines[index]
      const sides = 6
      if (!mesh) {
        const geometry = new THREE.BufferGeometry(), indices: number[] = []
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.length * sides * 3), 3).setUsage(THREE.DynamicDrawUsage))
        for (let i = 0; i < points.length - 1; i++) for (let j = 0; j < sides; j++) {
          const a = i * sides + j, b = i * sides + (j + 1) % sides, c = a + sides, d = b + sides
          indices.push(a, b, c, b, d, c)
        }
        geometry.setIndex(indices)
        mesh = new THREE.Mesh(geometry, this.material)
        mesh.castShadow = true; mesh.frustumCulled = false
        this.scene.add(mesh); this.lines[index] = mesh
      }
      mesh.visible = true
      const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
      const tangent = new THREE.Vector3(), n = new THREE.Vector3(), binormal = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
      for (let i = 0; i < points.length; i++) {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)]
        tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
        n.crossVectors(tangent, up)
        if (n.lengthSq() < 1e-6) n.set(1, 0, 0)
        n.normalize(); binormal.crossVectors(tangent, n).normalize()
        for (let j = 0; j < sides; j++) {
          const a = j / sides * Math.PI * 2, c = Math.cos(a) * .045, s = Math.sin(a) * .045
          position.setXYZ(i * sides + j, points[i][0] + n.x * c + binormal.x * s, points[i][1] + n.y * c + binormal.y * s, points[i][2] + n.z * c + binormal.z * s)
        }
      }
      position.needsUpdate = true; mesh.geometry.computeVertexNormals()
    }
  }

  dispose(): void {
    this.lines.forEach((line) => { this.scene.remove(line); line.geometry.dispose() })
    this.material.dispose()
  }
}
