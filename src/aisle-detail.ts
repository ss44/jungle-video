import * as T from 'three'
import type { Collection } from './collection'

type Picture = {
  id: number
  target: T.Mesh
  cover: T.MeshBasicMaterial
  spine?: T.MeshBasicMaterial
  close?: AbortController
}

// Deferred images must retain their own UVs and material during baking.
export class PictureMaterial extends T.MeshBasicMaterial {
  override visible = false
}

function show(material: T.MeshBasicMaterial, texture: T.Texture) {
  material.map = texture
  material.visible = true
}

function hide(material: T.MeshBasicMaterial) {
  material.visible = false
  // Release the renderer's cached map uniform while this shell stays alive.
  if (material.map) material.dispose()
  material.map = null
}

// The shell, collision shapes and picking geometry survive detail changes.
// Only the current aisle and its closest neighbor own canvas-backed surfaces.
export class AisleDetail {
  private pictures: Picture[] = []
  private signs: { material: T.MeshBasicMaterial; paint: () => T.Texture }[] = []
  private owner?: AbortController
  private cursor = 0

  constructor(private collection: Collection) {}

  sign(paint: () => T.Texture) {
    const material = new PictureMaterial()
    this.signs.push({ material, paint })
    return material
  }

  poster(id: number, target: T.Mesh) {
    const cover = new PictureMaterial()
    this.pictures.push({ id, target, cover })
    return cover
  }

  picture(id: number, target: T.Mesh) {
    const cover = new PictureMaterial()
    const spine = new PictureMaterial()
    this.pictures.push({ id, target, cover, spine })
    return { cover, spine }
  }

  get active() {
    return !!this.owner
  }
  includes(changed: Set<number>) {
    return this.pictures.some((p) => changed.has(p.id))
  }
  activate(redraw: () => void) {
    if (this.owner) return
    this.owner = new AbortController()
    this.collection.posters(
      this.pictures.map((p) => p.id),
      redraw,
      this.owner.signal,
    )
  }

  release() {
    if (!this.owner) return
    for (const { material } of this.signs) {
      material.map?.dispose()
      hide(material)
    }
    for (const p of this.pictures) {
      p.close?.abort()
      p.close = undefined
      hide(p.cover)
      if (p.spine) hide(p.spine)
    }
    this.owner.abort()
    this.owner = undefined
    this.cursor = 0
  }

  // Spend a bounded amount of each visible frame painting and uploading art.
  // No independent timers or callbacks can outlive the room.
  advance(position: T.Vector3, redraw: () => void) {
    if (!this.owner) return false
    let budget = 4
    const end = performance.now() + 3
    const total = this.signs.length + this.pictures.length
    while (this.cursor < total) {
      const sign = this.signs[this.cursor]
      if (sign) show(sign.material, sign.paint())
      else {
        const p = this.pictures[this.cursor - this.signs.length]!
        const pair = this.collection.tape(p.id)
        show(p.cover, pair.cover)
        if (p.spine) show(p.spine, pair.spine)
      }
      this.cursor++
      if (--budget === 0 || performance.now() >= end) return true
    }
    const large = this.collection.largeCover
    if (!large) return false
    for (const p of this.pictures) {
      const e = p.target.matrixWorld.elements
      const distanceSq = (e[12] - position.x) ** 2 + (e[14] - position.z) ** 2
      const near = p.spine ? 2.2 : 4.2
      if (p.close && distanceSq > (near + 0.5) ** 2) {
        show(p.cover, this.collection.tape(p.id).cover)
        p.close.abort()
        p.close = undefined
      } else if (!p.close && distanceSq < near ** 2) {
        p.close = new AbortController()
        show(p.cover, large(p.id, 320, p.close.signal, redraw))
        if (--budget === 0 || performance.now() >= end) return true
      }
    }
    return false
  }
}
