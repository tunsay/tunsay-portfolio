import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/**
 * Le cel shading : matériaux « toon » à trois tons francs (ombre, mi-teinte, lumière) et
 * contour d'encre par coque inversée (le même volume, gonflé le long des normales, dont on
 * ne dessine que l'intérieur, en noir). Les géométries courantes sont partagées.
 */

export const INK = '#21102c'

export class ToonKit {
  readonly gradient: THREE.DataTexture
  private materials = new Map<string, THREE.MeshToonMaterial>()
  private outlines = new Map<number, THREE.MeshBasicMaterial>()
  private geometries = new Map<string, THREE.BufferGeometry>()

  constructor() {
    this.gradient = new THREE.DataTexture(new Uint8Array([90, 175, 255]), 3, 1, THREE.RedFormat)
    this.gradient.minFilter = THREE.NearestFilter
    this.gradient.magFilter = THREE.NearestFilter
    this.gradient.generateMipmaps = false
    this.gradient.needsUpdate = true
  }

  /** matériau toon d'une couleur (partagé), ou propre à un objet avec `own` (pour le teinter seul) */
  mat(color: THREE.ColorRepresentation, own = false) {
    const key = String(color)
    const cached = !own && this.materials.get(key)
    if (cached) return cached
    const m = new THREE.MeshToonMaterial({ color, gradientMap: this.gradient })
    if (!own) this.materials.set(key, m)
    return m
  }

  private outline(thickness: number) {
    let m = this.outlines.get(thickness)
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })
      const t = thickness.toFixed(4)
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${t};`)
      }
      m.customProgramCacheKey = () => `ink-${t}`
      this.outlines.set(thickness, m)
    }
    return m
  }

  /** un objet toon, avec son contour d'encre (épaisseur en mètres, 0 pour aucun) */
  mesh(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation | THREE.Material, ink = 0.022) {
    const material = color instanceof THREE.Material ? color : this.mat(color)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    if (ink > 0) {
      const hull = new THREE.Mesh(geometry, this.outline(ink))
      hull.castShadow = false
      hull.receiveShadow = false
      mesh.add(hull)
    }
    return mesh
  }

  private shared<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let g = this.geometries.get(key) as T | undefined
    if (!g) {
      g = make()
      this.geometries.set(key, g)
    }
    return g
  }

  sphere(r: number, detail = 20) {
    return this.shared(`s${r}:${detail}`, () => new THREE.SphereGeometry(r, detail, Math.round(detail * 0.75)))
  }

  box(w: number, h: number, d: number, r = 0.04) {
    return this.shared(`b${w}:${h}:${d}:${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r))
  }

  cylinder(rTop: number, rBottom: number, h: number, segments = 16) {
    return this.shared(`c${rTop}:${rBottom}:${h}:${segments}`, () => new THREE.CylinderGeometry(rTop, rBottom, h, segments))
  }

  capsule(r: number, length: number) {
    return this.shared(`p${r}:${length}`, () => new THREE.CapsuleGeometry(r, length, 6, 16))
  }

  cone(r: number, h: number, segments = 14) {
    return this.shared(`k${r}:${h}:${segments}`, () => new THREE.ConeGeometry(r, h, segments))
  }

  dispose() {
    this.gradient.dispose()
    this.materials.forEach((m) => m.dispose())
    this.outlines.forEach((m) => m.dispose())
    this.geometries.forEach((g) => g.dispose())
  }
}

/** facilité : place un objet et le renvoie */
export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, scale?: [number, number, number] | number) {
  o.position.set(x, y, z)
  if (typeof scale === 'number') o.scale.setScalar(scale)
  else if (scale) o.scale.set(...scale)
  return o
}
