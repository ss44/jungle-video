import * as T from 'three'
import { PictureMaterial } from './aisle-detail'

type Part = T.Mesh<T.BufferGeometry, T.MeshBasicMaterial | T.MeshLambertMaterial>

// Write transformed vertices straight into the final batch. Solid colors share
// one draw call. Only pictures need UVs, only animated joints need normals.
function geometry(parts: Part[], lit: boolean, textured: boolean) {
  let count = 0
  for (const { geometry } of parts)
    count += geometry.index?.count ?? geometry.getAttribute('position').count
  const position = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const color = new T.BufferAttribute(new Uint8Array(count * 3), 3, true)
  const uv = textured ? new T.BufferAttribute(new Float32Array(count * 2), 2) : undefined
  const normals = lit ? new T.BufferAttribute(new Float32Array(count * 3), 3) : undefined
  const p = new T.Vector3(),
    n = new T.Vector3(),
    normalMatrix = new T.Matrix3()
  let out = 0
  for (const part of parts) {
    const { index, attributes } = part.geometry
    const { r, g, b } = part.material.color
    const matrix = lit ? part.matrix : part.matrixWorld
    normalMatrix.getNormalMatrix(matrix)
    const vertices = attributes.position!,
      normal = attributes.normal!
    const length = index?.count ?? vertices.count
    for (let i = 0; i < length; i++, out++) {
      const j = index ? index.getX(i) : i
      p.fromBufferAttribute(vertices, j).applyMatrix4(matrix)
      n.fromBufferAttribute(normal, j).applyNormalMatrix(normalMatrix)
      position.setXYZ(out, p.x, p.y, p.z)
      normals?.setXYZ(out, n.x, n.y, n.z)
      if (uv && attributes.uv) uv.setXY(out, attributes.uv.getX(j), attributes.uv.getY(j))
      const light = lit
        ? 1
        : (1 - 0.61 * Math.abs(n.x) - 0.58 * Math.max(0, -n.y)) * (0.46 + 0.54 * Math.min(1, p.y / 1.35))
      color.setXYZ(out, light * r, light * g, light * b)
    }
  }
  const result = new T.BufferGeometry()
  result.setAttribute('position', position)
  result.setAttribute('color', color)
  if (uv) result.setAttribute('uv', uv)
  if (normals) result.setAttribute('normal', normals)
  return result
}

export function bakeStaticGeometry(scene: T.Group, keep: Set<T.Mesh>) {
  scene.updateMatrixWorld(true)
  const batches = new Map<T.MeshBasicMaterial | null, Part[]>()
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || obj.material.transparent) return
    const key = obj.material.map || obj.material instanceof PictureMaterial ? obj.material : null
    let list = batches.get(key)
    if (!list) batches.set(key, (list = []))
    list.push(obj)
  })
  const solids = new Set<T.Material>()
  for (const [material, parts] of batches) {
    const fill = material ?? new T.MeshBasicMaterial()
    fill.vertexColors = true
    scene.add(new T.Mesh(geometry(parts, false, !!material), fill))
    for (const part of parts) {
      if (!material) {
        solids.add(part.material)
        part.material = fill
      }
      if (keep.has(part)) part.visible = false
      else part.removeFromParent()
    }
  }
  for (const m of solids) m.dispose()
}

// Combine rigid pieces in joint-local space so knees, elbows and heads can
// still animate independently. Source geometry and palette belong to the cast.
export function batchJoints(root: T.Group, material: T.MeshLambertMaterial) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Group)) return
    const parts = obj.children.filter(
      (child): child is Part => child instanceof T.Mesh && child.material.isMeshLambertMaterial,
    )
    if (!parts.length) return
    for (const part of parts) part.updateMatrix()
    obj.remove(...parts)
    obj.add(new T.Mesh(geometry(parts, true, false), material))
  })
}
