import * as THREE from 'three'
import { ToonKit, at } from './toon'

/**
 * Le ciel, la lumière et ce qui est loin (sol, collines, soleil, nuages), communs à tous les
 * niveaux. Chaque niveau a son ambiance (jour, crépuscule…) ; pendant le défilement d'un
 * niveau à l'autre, on passe de l'une à l'autre en douceur. Le lointain suit la caméra : on
 * ne s'en approche jamais.
 */

interface Palette {
  sky: [string, string, string]
  fog: string
  hemi: [string, string, number]
  sun: [string, number]
  /** direction de la lumière (vers la scène) */
  sunFrom: [number, number, number]
  /** disque du soleil : couleur, position dans le lointain, taille */
  disc: [string, [number, number, number], number]
  cloud: string
  hill: number
  /** étoiles (0 : invisibles, 1 : pleines) */
  stars: number
}

export type Ambience = 'day' | 'dusk' | 'night'

const PALETTES: Record<Ambience, Palette> = {
  day: {
    sky: ['#1f8bff', '#5fc8ff', '#b8f1ff'],
    fog: '#b8f1ff',
    hemi: ['#d6f0ff', '#4f9e2c', 1.5],
    sun: ['#fff1d0', 2.4],
    sunFrom: [-7, 13, 8],
    disc: ['#ffe23f', [-16, 16, -34], 2.2],
    cloud: '#ffffff',
    hill: 1,
    stars: 0,
  },
  dusk: {
    sky: ['#2b1d6b', '#d1497e', '#ffb35c'],
    fog: '#f59a6e',
    hemi: ['#ff9a78', '#2f2c70', 1.0],
    sun: ['#ff8748', 2.1],
    sunFrom: [-11, 5.5, -5],
    disc: ['#ff6a3d', [-22, 4.5, -40], 3.4],
    cloud: '#ffb3cf',
    hill: 0.72,
    stars: 0.15,
  },
  // nuit de cimetière : bleu profond, lune pâle, étoiles ; les lampes du niveau font le reste
  night: {
    sky: ['#03051a', '#0f1446', '#2a2c6b'],
    fog: '#141a44',
    hemi: ['#6170c4', '#0b0c26', 0.75],
    sun: ['#a9bcff', 1.0],
    sunFrom: [6, 12, 3],
    disc: ['#f6f2cf', [15, 17, -36], 2.4],
    cloud: '#3d4378',
    hill: 0.32,
    stars: 1,
  },
}

export class Sky {
  /** le lointain, recentré chaque image sur ce que regarde la caméra */
  readonly far = new THREE.Group()
  private canvas = document.createElement('canvas')
  private texture: THREE.CanvasTexture
  private hemi: THREE.HemisphereLight
  readonly sun: THREE.DirectionalLight
  private disc: THREE.Mesh
  private halo: THREE.Mesh
  private cloudMat: THREE.MeshToonMaterial
  private starMat!: THREE.PointsMaterial
  private hillMats: THREE.MeshToonMaterial[] = []
  private hillBase: THREE.Color[] = []
  private clouds: { cloud: THREE.Group; x0: number; speed: number }[] = []
  private from: Ambience = 'day'
  private to: Ambience = 'day'
  private mix = -1
  private c = [new THREE.Color(), new THREE.Color()]
  private own: { dispose: () => void }[] = []

  constructor(
    private scene: THREE.Scene,
    kit: ToonKit
  ) {
    this.canvas.width = 2
    this.canvas.height = 256
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    scene.background = this.texture
    scene.fog = new THREE.Fog('#b8f1ff', 34, 80)

    this.hemi = new THREE.HemisphereLight()
    scene.add(this.hemi)
    this.sun = new THREE.DirectionalLight()
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    const cam = this.sun.shadow.camera
    cam.left = -15
    cam.right = 15
    cam.top = 15
    cam.bottom = -15
    cam.near = 1
    cam.far = 50
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.02
    scene.add(this.sun, this.sun.target)

    // sol immense, collines, soleil et nuages
    scene.add(this.far)
    const ground = new THREE.Mesh(this.track(new THREE.CircleGeometry(120, 64)), kit.mat('#58d23a'))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.far.add(ground)
    ;[
      [-24, -30, 14, '#2fbf4a'],
      [-4, -36, 16, '#43d35c'],
      [18, -31, 13, '#29b544'],
      [34, -22, 11, '#3fcf55'],
      [-38, -18, 11, '#36c94f'],
    ].forEach(([x, z, r, color]) => {
      const mat = this.track(kit.mat(color as string, true))
      this.hillMats.push(mat)
      this.hillBase.push(mat.color.clone())
      const hill = kit.mesh(kit.sphere(1, 32), mat, 0.012)
      hill.scale.set(r as number, (r as number) * 0.42, (r as number) * 0.8)
      hill.position.set(x as number, -1, z as number)
      hill.castShadow = false
      this.far.add(hill)
    })
    this.disc = new THREE.Mesh(this.track(new THREE.SphereGeometry(1, 24, 16)), this.track(new THREE.MeshBasicMaterial({ fog: false })))
    this.halo = new THREE.Mesh(
      this.track(new THREE.CircleGeometry(1.55, 32)),
      this.track(new THREE.MeshBasicMaterial({ color: '#fff6a8', transparent: true, opacity: 0.45, fog: false }))
    )
    this.far.add(this.disc, this.halo)
    // étoiles : une demi-sphère de points, qui n'apparaissent qu'à la tombée de la nuit
    const stars: number[] = []
    for (let i = 0; i < 420; i++) {
      const a = Math.random() * Math.PI * 2
      const h = 0.12 + Math.random() * 0.88
      const r = 70
      stars.push(Math.cos(a) * r * Math.sqrt(1 - h * h), h * r * 0.6, Math.sin(a) * r * Math.sqrt(1 - h * h) - 20)
    }
    const starGeo = this.track(new THREE.BufferGeometry())
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3))
    this.starMat = this.track(new THREE.PointsMaterial({ color: '#fffbe0', size: 0.35, transparent: true, opacity: 0, fog: false, depthWrite: false }))
    this.far.add(new THREE.Points(starGeo, this.starMat))
    this.cloudMat = this.track(kit.mat('#ffffff', true))
    ;[
      [-14, 9, -20, 1.4],
      [-2, 10.5, -26, 1.8],
      [9, 8.6, -18, 1.2],
      [22, 10, -24, 1.6],
      [-26, 11, -28, 1.7],
    ].forEach(([x, y, z, k], i) => {
      const cloud = at(new THREE.Group(), x, y, z, k)
      ;[
        [0, 0, 0, 1],
        [-0.95, -0.2, 0.1, 0.72],
        [0.95, -0.15, 0, 0.78],
        [0.4, 0.5, -0.1, 0.7],
        [-0.45, 0.35, 0, 0.62],
      ].forEach(([cx, cy, cz, r]) => {
        const puff = kit.mesh(kit.sphere(r, 16), this.cloudMat, 0.05)
        puff.castShadow = false
        cloud.add(at(puff, cx, cy, cz))
      })
      this.far.add(cloud)
      this.clouds.push({ cloud, x0: x, speed: 0.25 + (i % 3) * 0.1 })
    })
    this.set('day')
  }

  private track<T extends { dispose: () => void }>(x: T) {
    this.own.push(x)
    return x
  }

  /** ambience immédiate (début de partie, niveau chargé directement) */
  set(ambience: Ambience) {
    this.from = this.to = ambience
    this.mix = -1
    this.apply(1)
  }

  /** commence un fondu d'ambiance ; `progress(t)` le fait avancer de 0 à 1 */
  fadeTo(ambience: Ambience) {
    this.from = this.to
    this.to = ambience
    this.mix = 0
  }

  progress(t: number) {
    if (this.mix < 0) return
    this.mix = t
    this.apply(t)
    if (t >= 1) this.mix = -1
  }

  private lerp(a: string, b: string, t: number) {
    return this.c[0].set(a).lerp(this.c[1].set(b), t)
  }

  private apply(t: number) {
    const a = PALETTES[this.from]
    const b = PALETTES[this.to]
    const ctx = this.canvas.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, 0, 256)
    ;[0, 0.55, 1].forEach((stop, i) => g.addColorStop(stop, `#${this.lerp(a.sky[i], b.sky[i], t).getHexString()}`))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 2, 256)
    this.texture.needsUpdate = true
    ;(this.scene.fog as THREE.Fog).color.copy(this.lerp(a.fog, b.fog, t))
    this.hemi.color.copy(this.lerp(a.hemi[0], b.hemi[0], t))
    this.hemi.groundColor.copy(this.lerp(a.hemi[1], b.hemi[1], t))
    this.hemi.intensity = a.hemi[2] + (b.hemi[2] - a.hemi[2]) * t
    this.sun.color.copy(this.lerp(a.sun[0], b.sun[0], t))
    this.sun.intensity = a.sun[1] + (b.sun[1] - a.sun[1]) * t
    ;(this.disc.material as THREE.MeshBasicMaterial).color.copy(this.lerp(a.disc[0], b.disc[0], t))
    ;(this.halo.material as THREE.MeshBasicMaterial).color.copy(this.lerp(a.disc[0], '#fff6a8', 0.6))
    const pa = a.disc[1]
    const pb = b.disc[1]
    this.disc.position.set(pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t)
    this.disc.scale.setScalar(a.disc[2] + (b.disc[2] - a.disc[2]) * t)
    this.halo.position.copy(this.disc.position).add(new THREE.Vector3(0, 0, -0.6))
    this.halo.scale.copy(this.disc.scale)
    this.cloudMat.color.copy(this.lerp(a.cloud, b.cloud, t))
    this.starMat.opacity = a.stars + (b.stars - a.stars) * t
    this.starMat.visible = this.starMat.opacity > 0.01
    const hill = a.hill + (b.hill - a.hill) * t
    this.hillMats.forEach((m, i) => m.color.copy(this.hillBase[i]).multiplyScalar(hill))
    this.sunFrom.set(...a.sunFrom).lerp(new THREE.Vector3(...b.sunFrom), t)
  }

  private sunFrom = new THREE.Vector3()

  /** le lointain et la lumière se recentrent sur ce que regarde la caméra */
  follow(target: THREE.Vector3, now: number) {
    this.far.position.set(target.x, 0, target.z)
    this.sun.target.position.copy(target)
    this.sun.position.copy(target).add(this.sunFrom)
    this.clouds.forEach(({ cloud, x0, speed }) => {
      cloud.position.x = ((x0 + now * speed + 40) % 80) - 40
    })
  }

  dispose() {
    this.texture.dispose()
    this.own.forEach((x) => x.dispose())
  }
}
