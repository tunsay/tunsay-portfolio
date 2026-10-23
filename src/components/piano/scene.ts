import * as THREE from 'three'
import { FALL_LOOKAHEAD, FIRST_KEY, LAST_KEY, FallingNote, isBlack } from './keys'

/**
 * Le piano à queue en 3D (three.js), entièrement construit en code : caisse laquée
 * extrudée d'un contour de piano à queue, couvercle ouvert, table d'harmonie, cordes,
 * 88 touches qui s'enfoncent. Le rendu ne tourne que lorsque quelque chose bouge.
 * Repère : mètres, le sol en y = 0, le clavier vers +z (face au joueur).
 */

export interface PianoSceneOptions {
  /** une touche jouée à la souris ou au doigt */
  onKey: (midi: number, down: boolean) => void
  /** couleur d'accent du site (touches enfoncées) */
  accent: string
}

// clavier
const WHITE_PITCH = 0.0235
const WHITE_W = WHITE_PITCH - 0.0011
const WHITE_L = 0.15
const WHITE_H = 0.022
const BLACK_W = 0.0125
const BLACK_L = 0.095
const BLACK_H = 0.022
const KEY_TOP = 0.74
const PRESS = 0.068 // angle d'enfoncement (rad)
const BLACK_TOP = KEY_TOP - WHITE_H * 0.4 + BLACK_H

// notes qui tombent : des barres lumineuses au-dessus de chaque touche, juste devant la caisse
const FALL_HEIGHT = 0.5
const FALL_SPEED = FALL_HEIGHT / FALL_LOOKAHEAD
const FALL_Z = 0.035
const FALL_Z_BLACK = 0.02
const MAX_BARS = 320

// cadrage : largeur minimale d'une touche blanche à l'écran, et nombre minimal de touches blanches visibles
const MIN_WHITE_PX = 24
const MIN_WHITES = 15
/** décalage du clavier sous le centre de l'image (fraction de la hauteur) */
const KEYS_LOW = 0.24

// caisse
const RIM_BOTTOM = 0.62
const RIM_TOP = 0.98
const RIM_THICK = 0.045
const LID_ANGLE = 0.6

const WHITE_COUNT = (() => {
  let n = 0
  for (let m = FIRST_KEY; m <= LAST_KEY; m++) if (!isBlack(m)) n++
  return n
})()
const KEYS_W = WHITE_COUNT * WHITE_PITCH
const HALF_W = KEYS_W / 2 + 0.065 // demi-largeur de la caisse
const DEPTH = 1.62

/** léger décalage des touches noires, comme sur un vrai clavier */
const BLACK_SHIFT: Record<number, number> = { 1: -0.18, 3: 0.18, 6: -0.22, 8: 0, 10: 0.22 }

/** contour du piano vu de dessus (x vers la droite, y vers le fond de la caisse) */
function outline() {
  const s = new THREE.Shape()
  s.moveTo(-HALF_W, 0)
  s.lineTo(HALF_W, 0)
  s.lineTo(HALF_W, 0.3)
  s.bezierCurveTo(HALF_W, 0.64, 0.24, 0.74, 0.03, 1.04)
  s.bezierCurveTo(-0.11, 1.25, -0.18, DEPTH, -0.47, DEPTH)
  s.quadraticCurveTo(-HALF_W, DEPTH, -HALF_W, DEPTH - 0.21)
  s.lineTo(-HALF_W, 0)
  return s
}

/** le même contour, rentré de `d` vers l'intérieur */
function inset(shape: THREE.Shape, d: number) {
  const pts = shape.getSpacedPoints(240)
  pts.pop()
  let area = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    area += a.x * b.y - b.x * a.y
  }
  const sign = area > 0 ? 1 : -1
  const out = pts.map((p, i) => {
    const prev = pts[(i - 1 + pts.length) % pts.length]
    const next = pts[(i + 1) % pts.length]
    const tx = next.x - prev.x
    const ty = next.y - prev.y
    const len = Math.hypot(tx, ty) || 1
    // normale vers l'intérieur
    return new THREE.Vector2(p.x - (sign * ty * d) / len, p.y + (sign * tx * d) / len)
  })
  return new THREE.Shape(out)
}

/** forme du plan horizontal (x, y) posée à plat : y du contour → -z */
function flat(geometry: THREE.BufferGeometry) {
  geometry.rotateX(-Math.PI / 2)
  return geometry
}

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, dir.length(), 12), material)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  return mesh
}

interface Key {
  midi: number
  pivot: THREE.Group
  mesh: THREE.Mesh
  material: THREE.MeshStandardMaterial
  angle: number
  holds: number
}

export class PianoScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30)
  private keys = new Map<number, Key>()
  private keyMeshes: THREE.Mesh[] = []
  private accent: THREE.Color
  private raf = 0
  private visible = true
  private frameHook: (() => boolean) | null = null
  private falling: FallingNote[] = []
  private bars!: THREE.InstancedMesh
  private barColors = { white: new THREE.Color(), black: new THREE.Color() }
  private tmp = { m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), c: new THREE.Color() }
  /** mouvement réduit demandé : pas de notes qui tombent (les touches s'enfoncent toujours) */
  readonly showsFallingNotes = !window.matchMedia('(prefers-reduced-motion: reduce)').matches

  /** les notes qui tombent sont-elles à l'écran en ce moment ? (sinon, pas besoin de délai de départ) */
  get fallingNotesOnScreen() {
    return this.showsFallingNotes && this.visible
  }
  private playback = new Set<number>()
  private nextPlayback = new Set<number>()
  private pointers = new Map<number, number>()
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
  private resizeObserver: ResizeObserver
  private disposables: { dispose: () => void }[] = []

  constructor(
    private host: HTMLElement,
    private opts: PianoSceneOptions
  ) {
    this.accent = new THREE.Color(opts.accent)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.domElement.className = 'piano__canvas'
    host.appendChild(this.renderer.domElement)

    this.buildLights()
    this.buildPiano()

    const canvas = this.renderer.domElement
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
    canvas.addEventListener('pointerleave', this.onPointerLeave)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(host)
    this.resize()
  }

  // ── construction ─────────────────────────────────

  private track<T extends { dispose: () => void }>(x: T) {
    this.disposables.push(x)
    return x
  }

  private buildLights() {
    // reflets de la laque : un petit studio (murs sombres, trois boîtes à lumière)
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const studio = new THREE.Scene()
    studio.add(new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshBasicMaterial({ color: 0x1a1d24, side: THREE.BackSide })))
    const panel = (w: number, h: number, color: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0.8, 0)
      studio.add(m)
    }
    panel(5, 1.6, 0xffffff, -1.5, 3.6, 2.5)
    panel(3, 1, 0xf2f6ff, 3, 2.6, -1)
    panel(6, 0.6, 0x8a94a8, 0, 1.4, 5)
    panel(3, 0.5, 0x9fd8cf, 0, 1.2, -5)
    const env = pmrem.fromScene(studio, 0.03).texture
    this.scene.environment = env
    this.track(env)
    pmrem.dispose()
    studio.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    })

    this.scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x1a2338, 1.1))
    const key = new THREE.DirectionalLight(0xfff4e6, 3.2)
    key.position.set(-1.6, 3.2, 2.2)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.left = -1.6
    key.shadow.camera.right = 1.6
    key.shadow.camera.top = 1.6
    key.shadow.camera.bottom = -1.6
    key.shadow.bias = -0.0004
    key.shadow.radius = 4
    this.scene.add(key)
    const fill = new THREE.DirectionalLight(0xdfe8ff, 1.1)
    fill.position.set(2.4, 1.8, 2.6)
    this.scene.add(fill)
    const rim = new THREE.DirectionalLight(this.accent, 1.4)
    rim.position.set(2.2, 1.6, -2.6)
    this.scene.add(rim)

    // ombre portée au sol, sur un sol invisible : on garde le fond de la page
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.38 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    this.scene.add(floor)
  }

  private buildPiano() {
    const lacquer = this.track(
      new THREE.MeshPhysicalMaterial({ color: 0x0a0b0e, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04 })
    )
    const wood = this.track(new THREE.MeshStandardMaterial({ color: 0x9c6b3c, roughness: 0.62 }))
    const plate = this.track(new THREE.MeshStandardMaterial({ color: 0xc08a2c, metalness: 0.75, roughness: 0.42 }))
    const brass = this.track(new THREE.MeshStandardMaterial({ color: 0xd2ac55, metalness: 1, roughness: 0.28 }))
    const felt = this.track(new THREE.MeshStandardMaterial({ color: 0x6b1420, roughness: 0.9 }))

    const shape = outline()
    const hole = inset(shape, RIM_THICK)

    // la ceinture (paroi laquée) avec son intérieur creux
    const rimShape = outline()
    rimShape.holes.push(new THREE.Path(hole.getPoints()))
    const rimGeo = flat(
      new THREE.ExtrudeGeometry(rimShape, {
        depth: RIM_TOP - RIM_BOTTOM,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 3,
        curveSegments: 64,
      })
    )
    rimGeo.translate(0, RIM_BOTTOM, 0)
    const rim = new THREE.Mesh(this.track(rimGeo), lacquer)
    rim.castShadow = true
    this.scene.add(rim)

    // fond, table d'harmonie (bois), cadre (doré), cordes
    const bottom = new THREE.Mesh(this.track(flat(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 64 }))), lacquer)
    bottom.position.y = RIM_BOTTOM
    bottom.castShadow = true
    this.scene.add(bottom)

    const board = new THREE.Mesh(this.track(flat(new THREE.ShapeGeometry(hole, 64))), wood)
    board.position.y = RIM_TOP - 0.2
    this.scene.add(board)

    const plateShape = inset(shape, RIM_THICK + 0.035)
    const frame = new THREE.Mesh(this.track(flat(new THREE.ExtrudeGeometry(plateShape, { depth: 0.012, bevelEnabled: false, curveSegments: 64 }))), plate)
    frame.position.y = RIM_TOP - 0.12
    this.scene.add(frame)

    // les cordes : des graves longues à gauche aux aigus courts à droite
    const strings: number[] = []
    const count = 84
    const y = RIM_TOP - 0.1
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1)
      const x0 = -HALF_W + 0.1 + u * (HALF_W * 2 - 0.2)
      const back = 0.28 + (1 - u) * (1 - u) * 1.05 + (1 - u) * 0.12
      const x1 = x0 - 0.08 * (1 - u)
      strings.push(x0, y, -0.12, x1, y, -back)
    }
    const stringGeo = this.track(new THREE.BufferGeometry())
    stringGeo.setAttribute('position', new THREE.Float32BufferAttribute(strings, 3))
    this.scene.add(new THREE.LineSegments(stringGeo, this.track(new THREE.LineBasicMaterial({ color: 0xece6d8, transparent: true, opacity: 0.45 }))))
    // bande de feutre rouge au bord du clavier
    const feltStrip = new THREE.Mesh(this.track(new THREE.BoxGeometry(HALF_W * 2 - 0.12, 0.012, 0.03)), felt)
    feltStrip.position.set(0, y + 0.004, -0.1)
    this.scene.add(feltStrip)

    // couvercle ouvert, charnière le long du côté gauche, et sa béquille
    const lidGeo = flat(new THREE.ExtrudeGeometry(shape, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 64 }))
    lidGeo.translate(HALF_W, 0, 0)
    const lid = new THREE.Mesh(this.track(lidGeo), lacquer)
    lid.castShadow = true
    const hinge = new THREE.Group()
    hinge.position.set(-HALF_W, RIM_TOP + 0.006, 0)
    hinge.rotation.z = LID_ANGLE
    hinge.add(lid)
    this.scene.add(hinge)
    const propX = HALF_W - 0.22
    const r = propX + HALF_W
    const propZ = -0.62
    this.scene.add(
      cylinderBetween(
        new THREE.Vector3(propX, RIM_TOP, propZ),
        new THREE.Vector3(-HALF_W + r * Math.cos(LID_ANGLE), RIM_TOP + r * Math.sin(LID_ANGLE), propZ),
        0.008,
        lacquer
      )
    )

    // pupitre
    const desk = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.56, 0.15, 0.01)), lacquer)
    desk.position.set(0.02, RIM_TOP + 0.07, -0.24)
    desk.rotation.x = -0.36
    desk.castShadow = true
    this.scene.add(desk)

    // pieds, lyre et pédales
    const legGeo = this.track(new THREE.CylinderGeometry(0.042, 0.03, RIM_BOTTOM, 20))
    const feet = [
      [-HALF_W + 0.09, -0.14],
      [HALF_W - 0.09, -0.14],
      [-0.38, -DEPTH + 0.2],
    ]
    feet.forEach(([x, z]) => {
      const leg = new THREE.Mesh(legGeo, lacquer)
      leg.position.set(x, RIM_BOTTOM / 2, z)
      leg.castShadow = true
      this.scene.add(leg)
      const shoe = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.033, 0.036, 0.03, 16)), brass)
      shoe.position.set(x, 0.015, z)
      this.scene.add(shoe)
    })
    const lyre = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.16, RIM_BOTTOM - 0.1, 0.04)), lacquer)
    lyre.position.set(0, (RIM_BOTTOM + 0.1) / 2, -0.26)
    lyre.castShadow = true
    this.scene.add(lyre)
    ;[-0.05, 0, 0.05].forEach((x) => {
      const pedal = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.026, 0.012, 0.09)), brass)
      pedal.position.set(x, 0.09, -0.2)
      this.scene.add(pedal)
    })

    // lit du clavier, joues, réglette avant
    const bed = new THREE.Mesh(this.track(new THREE.BoxGeometry(HALF_W * 2, 0.06, 0.18)), lacquer)
    bed.position.set(0, KEY_TOP - WHITE_H - 0.03, 0.09)
    bed.castShadow = true
    this.scene.add(bed)
    const cheekW = HALF_W - KEYS_W / 2
    ;[-1, 1].forEach((side) => {
      const cheek = new THREE.Mesh(this.track(new THREE.BoxGeometry(cheekW, 0.07, 0.18)), lacquer)
      cheek.position.set(side * (KEYS_W / 2 + cheekW / 2), KEY_TOP - 0.02, 0.09)
      cheek.castShadow = true
      this.scene.add(cheek)
    })
    const slip = new THREE.Mesh(this.track(new THREE.BoxGeometry(KEYS_W, 0.03, 0.018)), lacquer)
    slip.position.set(0, KEY_TOP - WHITE_H + 0.002, 0.171)
    this.scene.add(slip)

    this.buildKeys()
    this.buildBars()
  }

  private buildBars() {
    // en mélange additif, une couleur plus sombre est aussi plus transparente : ça sert de fondu
    const material = this.track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      })
    )
    this.bars = new THREE.InstancedMesh(this.track(new THREE.BoxGeometry(1, 1, 1)), material, MAX_BARS)
    this.bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.bars.frustumCulled = false
    this.barColors.white.copy(this.accent)
    this.barColors.black.copy(this.accent).offsetHSL(0.05, 0, -0.1)
    this.bars.setColorAt(0, this.barColors.white)
    this.bars.count = 0
    this.scene.add(this.bars)
  }

  /** place les barres : chacune descend vers sa touche et raccourcit pendant que la note sonne */
  private updateBars() {
    const { m, p, q, s, c } = this.tmp
    let n = 0
    for (const [dt, d, midi] of this.falling) {
      if (n >= MAX_BARS) break
      const key = this.keys.get(midi)
      if (!key) continue
      const black = isBlack(midi)
      const base = black ? BLACK_TOP : KEY_TOP
      const y0 = base + Math.max(0, dt) * FALL_SPEED
      const y1 = Math.min(base + (dt + d) * FALL_SPEED, KEY_TOP + FALL_HEIGHT)
      if (y1 - y0 < 0.002) continue
      p.set(key.pivot.position.x, (y0 + y1) / 2, black ? FALL_Z_BLACK : FALL_Z)
      s.set(black ? BLACK_W * 0.95 : WHITE_W * 0.8, y1 - y0, 0.012)
      m.compose(p, q, s)
      this.bars.setMatrixAt(n, m)
      // fondu à l'entrée de la piste, en haut
      const fade = Math.min(1, (KEY_TOP + FALL_HEIGHT - y0) / 0.1)
      c.copy(black ? this.barColors.black : this.barColors.white).multiplyScalar(fade)
      this.bars.setColorAt(n, c)
      n++
    }
    this.bars.count = n
    this.bars.instanceMatrix.needsUpdate = true
    if (this.bars.instanceColor) this.bars.instanceColor.needsUpdate = true
  }

  private buildKeys() {
    const whiteGeo = this.track(new THREE.BoxGeometry(WHITE_W, WHITE_H, WHITE_L))
    whiteGeo.translate(0, WHITE_H / 2, WHITE_L / 2)
    const blackGeo = this.track(new THREE.BoxGeometry(BLACK_W, BLACK_H, BLACK_L))
    blackGeo.translate(0, BLACK_H / 2, BLACK_L / 2)
    const left = -KEYS_W / 2
    let white = 0
    for (let m = FIRST_KEY; m <= LAST_KEY; m++) {
      const black = isBlack(m)
      const material = this.track(
        black
          ? new THREE.MeshPhysicalMaterial({ color: 0x0c0c0e, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 })
          : new THREE.MeshStandardMaterial({ color: 0xf3efe4, roughness: 0.38 })
      )
      const mesh = new THREE.Mesh(black ? blackGeo : whiteGeo, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.midi = m
      const pivot = new THREE.Group()
      if (black) {
        pivot.position.set(left + white * WHITE_PITCH + BLACK_SHIFT[m % 12] * BLACK_W, KEY_TOP - WHITE_H * 0.4, 0)
      } else {
        pivot.position.set(left + (white + 0.5) * WHITE_PITCH, KEY_TOP - WHITE_H, 0)
        white++
      }
      pivot.add(mesh)
      this.scene.add(pivot)
      this.keys.set(m, { midi: m, pivot, mesh, material, angle: 0, holds: 0 })
      this.keyMeshes.push(mesh)
    }
  }

  // ── cadrage ──────────────────────────────────────

  private resize() {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // le clavier de face, sur toute la largeur de l'écran ; sur un écran étroit, on zoome
    // sur le milieu du clavier pour que les touches restent assez larges pour le doigt
    const whites = Math.min(WHITE_COUNT, Math.max(MIN_WHITES, w / MIN_WHITE_PX))
    const span = whites * WHITE_PITCH * 1.03
    const middleC = this.keys.get(60)!.pivot.position.x
    const room = (KEYS_W - span) / 2
    const centerX = room > 0 ? Math.min(room, Math.max(-room, middleC)) : 0
    const target = new THREE.Vector3(centerX, KEY_TOP, 0.08)
    const dir = new THREE.Vector3(0, 0.85, 1).normalize()
    const vfov = (this.camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect)
    // assez de recul aussi pour voir les notes tomber au-dessus du clavier (écrans très larges)
    const dist = Math.max(span / 2 / Math.tan(hfov / 2), 0.3 / Math.tan(vfov / 2))
    this.camera.position.copy(target).addScaledVector(dir, dist)
    this.camera.lookAt(target)
    // le clavier dans le bas de l'image, les notes qui tombent et la caisse au-dessus
    this.camera.setViewOffset(w, h, 0, -KEYS_LOW * h, w, h)
    this.camera.updateProjectionMatrix()
    this.render()
  }

  // ── touches ──────────────────────────────────────

  /** enfonce une touche (comptée : plusieurs sources peuvent la tenir) */
  press(midi: number) {
    const key = this.keys.get(midi)
    if (!key) return
    key.holds++
    this.kick()
  }

  release(midi: number) {
    const key = this.keys.get(midi)
    if (!key || key.holds === 0) return
    key.holds--
    this.kick()
  }

  /** pendant la lecture d'un morceau : appelé à chaque image, renvoie false quand c'est fini */
  setFrameHook(hook: ((down: Set<number>, falling: FallingNote[], lookahead: number) => boolean) | null) {
    if (hook) {
      this.frameHook = () => hook(this.nextPlayback, this.falling, this.showsFallingNotes ? FALL_LOOKAHEAD : 0)
    } else {
      this.frameHook = null
      this.playback.forEach((m) => this.release(m))
      this.playback.clear()
      this.falling.length = 0
      this.bars.count = 0
    }
    this.kick()
  }

  setVisible(visible: boolean) {
    this.visible = visible
    if (visible) this.kick()
  }

  private kick() {
    if (!this.raf && this.visible) this.raf = requestAnimationFrame(this.frame)
  }

  private frame = () => {
    this.raf = 0
    let busy = false
    if (this.frameHook) {
      busy = this.frameHook()
      // touches du morceau : on enfonce les nouvelles, on relâche celles qui sont finies
      this.nextPlayback.forEach((m) => {
        if (!this.playback.has(m)) this.press(m)
      })
      this.playback.forEach((m) => {
        if (!this.nextPlayback.has(m)) this.release(m)
      })
      const swap = this.playback
      this.playback = this.nextPlayback
      this.nextPlayback = swap
      if (this.showsFallingNotes) this.updateBars()
      if (!busy) this.setFrameHook(null)
    }
    this.keys.forEach((key) => {
      const target = key.holds > 0 ? PRESS : 0
      if (Math.abs(target - key.angle) < 0.0005) {
        key.angle = target
        return
      }
      key.angle += (target - key.angle) * (target > key.angle ? 0.6 : 0.32)
      key.pivot.rotation.x = key.angle
      const glow = key.angle / PRESS
      key.material.emissive.copy(this.accent).multiplyScalar(glow * (isBlack(key.midi) ? 0.9 : 0.55))
      busy = true
    })
    this.render()
    if (busy) this.kick()
  }

  private render() {
    if (this.visible) this.renderer.render(this.scene, this.camera)
  }

  // ── jeu à la souris et au doigt ──────────────────

  private keyAt(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hit = this.raycaster.intersectObjects(this.keyMeshes, false)[0]
    return hit ? (hit.object.userData.midi as number) : null
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const midi = this.keyAt(e)
    if (midi === null) return
    this.pointers.set(e.pointerId, midi)
    if (e.pointerType === 'mouse') {
      try {
        // le glissando continue même si la souris sort un instant du piano
        this.renderer.domElement.setPointerCapture(e.pointerId)
      } catch {
        /* pointeur déjà relâché : sans importance */
      }
    }
    this.opts.onKey(midi, true)
  }

  private onPointerMove = (e: PointerEvent) => {
    // bouton relâché hors de la fenêtre (Alt+Tab…) : on ne joue pas au simple survol
    if (e.pointerType === 'mouse' && e.buttons === 0 && this.pointers.has(e.pointerId)) {
      this.onPointerUp(e)
      return
    }
    const current = this.pointers.get(e.pointerId)
    const midi = this.keyAt(e)
    if (e.pointerType === 'mouse') this.renderer.domElement.style.cursor = midi === null ? '' : 'pointer'
    if (current === undefined) return
    // glissando : on passe d'une touche à l'autre sans relever le doigt
    if (midi !== null && midi !== current) {
      this.opts.onKey(current, false)
      this.opts.onKey(midi, true)
      this.pointers.set(e.pointerId, midi)
    }
  }

  private onPointerUp = (e: PointerEvent) => {
    const current = this.pointers.get(e.pointerId)
    if (current === undefined) return
    this.pointers.delete(e.pointerId)
    this.opts.onKey(current, false)
  }

  private onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') this.onPointerUp(e)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resizeObserver.disconnect()
    const canvas = this.renderer.domElement
    canvas.removeEventListener('pointerdown', this.onPointerDown)
    canvas.removeEventListener('pointermove', this.onPointerMove)
    canvas.removeEventListener('pointerup', this.onPointerUp)
    canvas.removeEventListener('pointercancel', this.onPointerUp)
    canvas.removeEventListener('pointerleave', this.onPointerLeave)
    this.disposables.forEach((x) => x.dispose())
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose()
        const materials = Array.isArray(o.material) ? o.material : [o.material]
        materials.forEach((m: THREE.Material) => m.dispose())
      }
      if (o instanceof THREE.DirectionalLight) o.shadow.map?.dispose()
    })
    this.renderer.dispose()
    // le contexte WebGL est rendu tout de suite, sans attendre le ramasse-miettes
    this.renderer.forceContextLoss()
    canvas.remove()
  }
}

/** WebGL 2 disponible ? (sinon : liste des morceaux, sans 3D) */
export function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas')
    return !!canvas.getContext('webgl2')
  } catch {
    return false
  }
}
