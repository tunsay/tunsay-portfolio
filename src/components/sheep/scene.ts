import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Cell, Dir, GameState, Outcome, SIZE, STEP, initialState, isWall } from './level'
import { ToonKit, at } from './toon'
import { buildSheep, buildWolf, SheepRig, WolfRig } from './models'
import { buildFarm } from './decor'
import type { FarmSfx } from './sfx'

/**
 * L'énigme en 3D (three.js) : le plateau dans sa ferme, le loup et les moutons, en cel shading.
 * La logique (level.ts) est instantanée ; ici, on ne fait que la mettre en scène. Un pas du
 * loup dure moins de 0,1 s et un nouveau coup repart de la position affichée : jamais d'attente.
 * Le rendu tourne en continu tant que le bloc est à l'écran (les animaux vivent).
 */

export interface SheepSceneOptions {
  /** les bruitages, s'ils existent déjà (créés au premier geste du visiteur) */
  sound: () => FarmSfx | null
}

const BOARD_Y = 0.3
/** durées (s) : pas du loup, mouton poussé, gonflement avant l'éclatement, écart entre deux vagues */
const MOVE = 0.085
const PUSH = 0.1
const INFLATE = 0.48
const WAVE_GAP = 0.14

const ease = (p: number) => 1 - Math.pow(1 - p, 3)
const clamp01 = (p: number) => Math.min(1, Math.max(0, p))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const towards = (from: number, to: number, k: number) => from + wrap(to - from) * k
const yawOf = (dir: Dir) => Math.atan2(STEP[dir][0], STEP[dir][1])
const cellToWorld = (c: Cell, out = new THREE.Vector3()) => out.set(c.x - (SIZE - 1) / 2, BOARD_Y, c.y - (SIZE - 1) / 2)
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

/** un déplacement d'une case à l'autre, avec un petit saut */
class Mover {
  pos = new THREE.Vector3()
  private from = new THREE.Vector3()
  readonly to = new THREE.Vector3()
  private t0 = -1
  private dur = 0
  private hop = 0

  place(p: THREE.Vector3) {
    this.pos.copy(p)
    this.to.copy(p)
    this.t0 = -1
  }

  go(p: THREE.Vector3, now: number, dur: number, hop: number) {
    this.from.copy(this.pos)
    this.to.copy(p)
    this.t0 = now
    this.dur = dur
    this.hop = hop
  }

  /** renvoie la hauteur du saut en cours */
  update(now: number) {
    if (this.t0 < 0) return 0
    const p = clamp01((now - this.t0) / this.dur)
    this.pos.lerpVectors(this.from, this.to, ease(p))
    if (p >= 1) this.t0 = -1
    return this.hop * Math.sin(Math.PI * p)
  }
}

interface WolfActor {
  rig: WolfRig
  mover: Mover
  yaw: number
  yawTarget: number
  lastInput: number
  moveT0: number
  pushT0: number
  bumpT0: number
  bumpDir: THREE.Vector3
  poofT0: number
  cheerT0: number
  blinkT0: number
  blinkAt: number
  lookAt: number
  lookYaw: number
}

interface SheepActor {
  id: number
  rig: SheepRig
  mover: Mover
  mode: 'idle' | 'spawn' | 'inflate' | 'gone'
  /** début du mode en cours (apparition, gonflement) */
  t0: number
  phase: number
  yaw: number
  yawTarget: number
  turnAt: number
  hopT0: number
  hopAt: number
  blinkT0: number
  blinkAt: number
  reactT0: number
  /** hauteur de voix propre à ce mouton */
  voice: number
  bleatT0: number
  bleatLen: number
  bleatAt: number
}

interface Bit {
  obj: THREE.Mesh
  vel: THREE.Vector3
  spin: THREE.Vector3
  t0: number
  life: number
  size: number
  active: boolean
}

const CONFETTI = ['#ff3d7f', '#ffd21f', '#2ee6ff', '#7cff4f', '#b14dff', '#ff8a1f']

export class SheepScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120)
  private camBase = new THREE.Vector3()
  private kit = new ToonKit()
  private farm: { update: (now: number) => void }
  private wolf!: WolfActor
  private sheep: SheepActor[] = []
  private crates = new Map<string, THREE.Object3D>()
  private wobbles: { obj: THREE.Object3D; t0: number }[] = []
  private puffs: Bit[] = []
  private confetti: Bit[] = []
  private rings: { obj: THREE.Mesh; t0: number; active: boolean }[] = []
  private shakeT0 = -10
  private shakeAmp = 0
  /** dernier bêlement spontané : on évite que tout le troupeau bêle en même temps */
  private lastChatter = 0
  private winAt = -1
  private raf = 0
  private visible = false
  private last = 0
  private resizeObserver: ResizeObserver
  private sky: THREE.Texture
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(
    private host: HTMLElement,
    state: GameState,
    private opts: SheepSceneOptions
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.domElement.className = 'sheep__canvas'
    host.appendChild(this.renderer.domElement)

    this.sky = this.buildSky()
    this.buildLights()
    this.farm = buildFarm(this.kit, this.scene)
    this.buildBoard()
    // tous les moutons du niveau existent, même ceux déjà éclatés (un retour en arrière les ramène)
    this.buildActors(initialState())
    if (state.moves) this.restore(state)
    this.buildParticles()

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(host)
    this.resize()
  }

  private get now() {
    return performance.now() / 1000
  }

  // ── construction ─────────────────────────────────

  private buildSky() {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 256
    const ctx = canvas.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, 0, 256)
    g.addColorStop(0, '#1f8bff')
    g.addColorStop(0.55, '#5fc8ff')
    g.addColorStop(1, '#b8f1ff')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 2, 256)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    this.scene.background = texture
    this.scene.fog = new THREE.Fog('#b8f1ff', 34, 80)
    return texture
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight('#d6f0ff', '#4f9e2c', 1.5))
    const sun = new THREE.DirectionalLight('#fff1d0', 2.4)
    sun.position.set(-7, 13, 8)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    const cam = sun.shadow.camera
    cam.left = -13
    cam.right = 13
    cam.top = 13
    cam.bottom = -13
    cam.near = 1
    cam.far = 40
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.02
    this.scene.add(sun)
  }

  private buildBoard() {
    const kit = this.kit
    // socle de terre, damier d'herbe, caisses à croisillon
    this.scene.add(at(kit.mesh(kit.box(SIZE + 0.7, 0.26, SIZE + 0.7, 0.1), '#a85a22', 0.035), 0, 0.13, 0))
    const planks = this.plankGeometry()
    const p = new THREE.Vector3()
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        cellToWorld({ x, y }, p)
        const wall = isWall(x, y)
        const color = wall ? '#6e3814' : (x + y) % 2 ? '#4fcf38' : '#7ee84a'
        const tile = at(kit.mesh(kit.box(0.97, 0.08, 0.97, 0.02), color, 0), p.x, BOARD_Y - 0.04, p.z)
        tile.castShadow = false
        this.scene.add(tile)
        if (wall) {
          const crate = at(new THREE.Group(), p.x, BOARD_Y, p.z)
          crate.add(at(kit.mesh(kit.box(0.84, 0.6, 0.84, 0.05), '#e0892e', 0.025), 0, 0.3, 0))
          crate.add(at(kit.mesh(planks, '#8a4513', 0), 0, 0.3, 0))
          this.scene.add(crate)
          this.crates.set(`${x},${y}`, crate)
        }
      }
    }
  }

  /** les planches en X sur les cinq faces visibles d'une caisse, fusionnées en un seul objet */
  private plankGeometry() {
    const parts: THREE.BufferGeometry[] = []
    const add = (g: THREE.BufferGeometry, m: THREE.Matrix4) => parts.push(g.applyMatrix4(m))
    const e = new THREE.Euler()
    const m = new THREE.Matrix4()
    const diag = Math.hypot(0.84, 0.6) - 0.12
    const tilt = Math.atan2(0.6, 0.84)
    ;[-1, 1].forEach((s) => {
      // dessus
      add(new THREE.BoxGeometry(1.0, 0.03, 0.09), m.makeRotationFromEuler(e.set(0, (s * Math.PI) / 4, 0)).setPosition(0, 0.305, 0))
      // faces avant/arrière, puis côtés
      ;[-1, 1].forEach((f) => {
        add(new THREE.BoxGeometry(diag, 0.08, 0.03), m.makeRotationFromEuler(e.set(0, 0, s * tilt)).setPosition(0, 0, f * 0.425))
        add(new THREE.BoxGeometry(0.03, 0.08, diag), m.makeRotationFromEuler(e.set(s * tilt, 0, 0)).setPosition(f * 0.425, 0, 0))
      })
    })
    const merged = mergeGeometries(parts)
    parts.forEach((g) => g.dispose())
    return merged
  }

  private buildActors(state: GameState) {
    const now = this.now
    const wolf = buildWolf(this.kit)
    this.scene.add(wolf.root)
    this.wolf = {
      rig: wolf,
      mover: new Mover(),
      yaw: 0,
      yawTarget: 0,
      lastInput: now,
      moveT0: -10,
      pushT0: -10,
      bumpT0: -10,
      bumpDir: new THREE.Vector3(),
      poofT0: now,
      cheerT0: -10,
      blinkT0: -10,
      blinkAt: now + 2,
      lookAt: now + 1,
      lookYaw: 0,
    }
    this.wolf.mover.place(cellToWorld(state.wolf))

    state.sheep.forEach((s, i) => {
      const rig = buildSheep(this.kit)
      this.scene.add(rig.root)
      const actor: SheepActor = {
        id: s.id,
        rig,
        mover: new Mover(),
        // arrivée en cascade quand le bloc s'affiche
        mode: 'spawn',
        t0: now + 0.25 + i * 0.07,
        phase: Math.random() * 10,
        yaw: rnd(-0.4, 0.4),
        yawTarget: 0,
        turnAt: now + rnd(2, 6),
        hopT0: -10,
        hopAt: now + rnd(3, 9),
        blinkT0: -10,
        blinkAt: now + rnd(1, 4),
        reactT0: -10,
        voice: rnd(0.85, 1.35),
        bleatT0: -10,
        bleatLen: 0.5,
        bleatAt: now + rnd(2, 12),
      }
      actor.mover.place(cellToWorld(s))
      this.sheep[s.id] = actor
    })
  }

  private buildParticles() {
    for (let i = 0; i < 70; i++) {
      const obj = this.kit.mesh(this.kit.sphere(0.1, 10), '#ffffff', 0.016)
      obj.castShadow = false
      obj.visible = false
      this.scene.add(obj)
      this.puffs.push({ obj, vel: new THREE.Vector3(), spin: new THREE.Vector3(), t0: 0, life: 1, size: 1, active: false })
    }
    const paper = new THREE.PlaneGeometry(0.11, 0.06)
    for (let i = 0; i < 140; i++) {
      const obj = new THREE.Mesh(paper, new THREE.MeshBasicMaterial({ color: CONFETTI[i % CONFETTI.length], side: THREE.DoubleSide }))
      obj.visible = false
      this.scene.add(obj)
      this.confetti.push({ obj, vel: new THREE.Vector3(), spin: new THREE.Vector3(), t0: 0, life: 1, size: 1, active: false })
    }
    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 40)
    for (let i = 0; i < 8; i++) {
      const obj = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide }))
      obj.visible = false
      this.scene.add(obj)
      this.rings.push({ obj, t0: 0, active: false })
    }
  }

  // ── cadrage ──────────────────────────────────────

  private resize() {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // le plateau et sa clôture entiers à l'écran, vus de trois quarts, avec de la ferme autour ;
    // un peu sous le centre, pour laisser le haut de l'écran au titre et aux compteurs
    const target = new THREE.Vector3(0, BOARD_Y, 0.2)
    const dir = new THREE.Vector3(0, 0.95, 1).normalize()
    const vfov = (this.camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect)
    // en portrait, la clôture peut frôler les bords : le plateau gagne en taille
    const halfW = this.camera.aspect < 0.8 ? 4.5 : 5.2
    const dist = Math.max(halfW / Math.tan(hfov / 2), 5.3 / Math.tan(vfov / 2))
    this.camBase.copy(target).addScaledVector(dir, dist)
    this.camera.position.copy(this.camBase)
    this.camera.lookAt(target)
    this.camera.setViewOffset(w, h, 0, -0.07 * h, w, h)
    this.camera.updateProjectionMatrix()
    if (!this.raf) this.renderer.render(this.scene, this.camera)
  }

  setVisible(visible: boolean) {
    if (visible === this.visible) return
    this.visible = visible
    if (visible && !this.raf) {
      this.last = this.now
      this.raf = requestAnimationFrame(this.frame)
    } else if (!visible) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      this.opts.sound()?.setAmbience(false)
    }
  }

  /** un mouton bêle : le son (placé à gauche ou à droite selon sa case) et la bouche qui s'ouvre */
  private bleat(a: SheepActor, opts: { pitch?: number; length?: number; volume?: number; delay?: number } = {}) {
    const length = opts.length ?? rnd(0.4, 0.75)
    a.bleatT0 = this.now + (opts.delay ?? 0)
    a.bleatLen = length
    this.opts.sound()?.bleat({
      pitch: a.voice * (opts.pitch ?? 1),
      length,
      volume: opts.volume,
      delay: opts.delay,
      pan: a.mover.to.x / 4.5,
    })
  }

  // ── le jeu → la scène ────────────────────────────

  /** un coup vient d'être joué : `state` est l'état d'après */
  play(state: GameState, outcome: Outcome) {
    const now = this.now
    const sfx = this.opts.sound()
    const w = this.wolf
    w.lastInput = now
    w.yawTarget = yawOf(outcome.dir)

    if (outcome.kind === 'blocked') {
      w.bumpT0 = now
      w.bumpDir.set(STEP[outcome.dir][0], 0, STEP[outcome.dir][1])
      sfx?.bump()
      if (outcome.by === 'wall') {
        const crate = this.crates.get(`${outcome.at.x},${outcome.at.y}`)
        if (crate) this.wobbles.push({ obj: crate, t0: now })
      } else if (outcome.sheep !== undefined) {
        // le mouton coincé proteste
        const s = this.sheep[outcome.sheep]
        s.reactT0 = now
        this.bleat(s, { pitch: 1.25, length: 0.3, delay: 0.05 })
      }
      return
    }

    w.mover.go(cellToWorld(state.wolf), now, MOVE, 0.13)
    w.moveT0 = now
    if (outcome.kind === 'move') {
      sfx?.step()
      // le loup arrive tout contre un mouton : souvent, il bêle de peur
      const wolfAt = cellToWorld(state.wolf)
      const scared = this.sheep.find((s) => s.mode === 'idle' && s.mover.to.distanceTo(wolfAt) < 1.05)
      if (scared && now - scared.bleatT0 > 1.2 && Math.random() < 0.65) this.bleat(scared, { pitch: 1.3, length: rnd(0.25, 0.4), delay: 0.04 })
      return
    }

    // poussée : le mouton glisse d'une case et se retourne, outré, vers le loup
    w.pushT0 = now
    const pushed = this.sheep[outcome.sheep]
    pushed.mover.go(cellToWorld(outcome.to), now, PUSH, 0.07)
    pushed.yawTarget = yawOf(outcome.dir) + Math.PI
    pushed.reactT0 = now
    sfx?.push()
    this.bleat(pushed, { pitch: 1.1, length: 0.5 })

    let lastPop = 0
    outcome.popped.forEach((wave, i) =>
      wave.forEach((id) => {
        const s = this.sheep[id]
        s.mode = 'inflate'
        s.t0 = now + PUSH + i * WAVE_GAP
        lastPop = Math.max(lastPop, s.t0 + INFLATE)
        sfx?.inflate(INFLATE, s.t0 - now)
        // « bêê ? » inquiet, de plus en plus aigu, pendant qu'il gonfle
        this.bleat(s, { pitch: 1.45, length: INFLATE * 0.8, volume: 0.8, delay: s.t0 - now })
      })
    )
    if (outcome.popped.length && state.sheep.length === 0) this.winAt = lastPop + 0.35
  }

  /** retour en arrière ou partie recommencée : la scène rejoint `state` */
  restore(state: GameState) {
    const now = this.now
    this.winAt = -1
    const w = this.wolf
    w.lastInput = now
    w.cheerT0 = -10
    const target = cellToWorld(state.wolf)
    const d = w.mover.to.distanceTo(target)
    if (d > 1.01) {
      w.mover.place(target)
      w.poofT0 = now
    } else if (d > 0.01) {
      w.yawTarget = Math.atan2(w.mover.to.x - target.x, w.mover.to.z - target.z)
      w.mover.go(target, now, 0.12, 0.1)
    }

    const alive = new Map(state.sheep.map((s) => [s.id, s]))
    this.sheep.forEach((a) => {
      const s = alive.get(a.id)
      this.resetPose(a)
      if (!s) {
        a.mode = 'gone'
        a.rig.root.visible = false
        return
      }
      const to = cellToWorld(s)
      if (a.mode === 'gone' || a.mode === 'inflate') {
        a.mover.place(to)
        a.mode = 'spawn'
        a.t0 = now
      } else if (a.mover.to.distanceTo(to) > 0.01) {
        a.mover.go(to, now, 0.12, 0.12)
      }
    })
  }

  private resetPose(a: SheepActor) {
    const r = a.rig
    r.root.visible = true
    r.root.scale.setScalar(1)
    r.body.scale.setScalar(1)
    r.body.rotation.set(0, 0, 0)
    r.legs.forEach((l) => l.scale.setScalar(1))
    r.wool.color.set('#ffffff')
  }

  // ── animation ────────────────────────────────────

  private frame = () => {
    this.raf = requestAnimationFrame(this.frame)
    const now = this.now
    const dt = Math.min(0.05, now - this.last)
    this.last = now

    // l'ambiance démarre dès que les bruitages existent (premier geste du visiteur), et
    // reprend en revenant sur le bloc (rien tant que le son est coupé hors du bloc)
    const sfx = this.opts.sound()
    if (sfx && !sfx.hasAmbience) sfx.setAmbience(true)

    this.farm.update(now)
    this.updateWolf(now, dt)
    this.sheep.forEach((s) => this.updateSheep(s, now, dt))
    this.updateWobbles(now)
    this.updateParticles(now, dt)
    if (this.winAt > 0 && now >= this.winAt) this.celebrate(now)

    // secousse de caméra à chaque éclatement
    const k = 1 - clamp01((now - this.shakeT0) / 0.35)
    this.camera.position.copy(this.camBase)
    if (k > 0 && !this.reduced) {
      const a = this.shakeAmp * k * k
      this.camera.position.x += rnd(-a, a)
      this.camera.position.y += rnd(-a, a)
    }
    this.renderer.render(this.scene, this.camera)
  }

  private blink(now: number, actor: { blinkT0: number; blinkAt: number }) {
    if (now > actor.blinkAt) {
      actor.blinkT0 = now
      actor.blinkAt = now + rnd(2, 5.5)
    }
    return now - actor.blinkT0 < 0.12
  }

  private updateWolf(now: number, dt: number) {
    const w = this.wolf
    const r = w.rig
    const lift = w.mover.update(now)
    const pos = w.mover.pos
    let x = pos.x
    let y = BOARD_Y + lift
    let z = pos.z
    let spin = 0

    // il se cogne : petit élan vers l'obstacle et retour
    const bp = (now - w.bumpT0) / 0.2
    if (bp >= 0 && bp < 1) {
      const k = Math.sin(Math.PI * bp) * 0.2
      x += w.bumpDir.x * k
      z += w.bumpDir.z * k
    }
    // victoire : deux sauts en vrille
    const cp = (now - w.cheerT0) / 1.5
    if (cp >= 0 && cp < 1) {
      y += Math.abs(Math.sin(cp * Math.PI * 2)) * 0.75
      spin = ease(cp) * Math.PI * 4
    }
    r.root.position.set(x, y, z)
    w.yaw = towards(w.yaw, w.yawTarget, 1 - Math.exp(-dt * 32))
    r.root.rotation.y = w.yaw + spin

    // apparition (début, ou retour en arrière lointain) : pouf élastique
    const pp = clamp01((now - w.poofT0) / 0.4)
    r.root.scale.setScalar(pp < 1 ? 1 + Math.sin(pp * Math.PI * 2.5) * 0.25 * (1 - pp) : 1)

    const idle = now - w.lastInput
    // étirement au départ du saut, écrasement à l'arrivée
    const mp = (now - w.moveT0) / 0.2
    const squash = mp >= 0 && mp < 1 ? Math.sin(mp * Math.PI * 2) * (1 - mp) * 0.22 : 0
    const breathe = Math.sin(now * (idle > 4 ? 9 : 3)) * (idle > 4 ? 0.04 : 0.025)
    r.body.scale.set(1 - squash * 0.5 - breathe * 0.4, 1 + squash + breathe, 1 - squash * 0.5)
    // coup d'épaule en poussant
    const pu = (now - w.pushT0) / 0.26
    r.body.rotation.x = pu >= 0 && pu < 1 ? Math.sin(Math.PI * pu) * 0.32 : 0
    // pattes qui moulinent pendant le pas
    r.legs.forEach((leg, i) => {
      leg.rotation.x = mp >= 0 && mp < 0.6 ? Math.sin(mp * 30 + i * Math.PI) * 0.6 : 0
    })

    // la tête : regarde autour quand on ne touche à rien, secoue « non » en se cognant
    if (idle > 1.2 && now > w.lookAt) {
      w.lookYaw = rnd(-0.8, 0.8)
      w.lookAt = now + rnd(1.2, 3)
    }
    const headYaw = idle > 1.2 ? w.lookYaw : 0
    const hb = (now - w.bumpT0) / 0.5
    const shake = hb >= 0 && hb < 1 ? Math.sin(hb * 34) * 0.4 * (1 - hb) : 0
    r.head.rotation.y = towards(r.head.rotation.y, headYaw, 1 - Math.exp(-dt * 8)) + shake * 0.3
    r.head.rotation.z = idle > 1.2 ? Math.sin(now * 1.1) * 0.14 : r.head.rotation.z * 0.8

    // langue pendante après quelques secondes sans bouger
    const tongue = clamp01((idle - 4) * 3)
    r.tongue.scale.set(tongue, tongue * (0.35 + Math.sin(now * 16) * 0.08), tongue * 1.4)
    // queue qui frétille, oreilles qui frémissent
    r.tail.rotation.y = Math.sin(now * (idle < 0.6 ? 20 : 7)) * 0.55
    r.ears.forEach((ear, i) => {
      ear.rotation.x = Math.max(0, Math.sin(now * 2.3 + i * 2) - 0.92) * 4
    })
    const squint = hb >= 0 && hb < 1 ? 0.35 : 1
    const shut = this.blink(now, w) ? 0.12 : squint
    r.eyes.forEach((e) => e.scale.set(1, shut, 1))
  }

  private updateSheep(a: SheepActor, now: number, dt: number) {
    const r = a.rig
    if (a.mode === 'gone') return
    const lift = a.mover.update(now)
    const pos = a.mover.pos
    let y = BOARD_Y + lift
    let x = pos.x
    let sx = 1
    let sy = 1
    let sz = 1
    let wide = 1

    if (a.mode === 'spawn') {
      const sp = (now - a.t0) / 0.5
      if (sp < 0) {
        r.root.visible = false
        return
      }
      r.root.visible = true
      // chute depuis le ciel et rebond élastique
      const s = sp >= 1 ? 1 : 1 - Math.cos(sp * Math.PI * 3) * Math.exp(-sp * 5) * 0.9
      r.root.scale.setScalar(Math.max(0.01, s))
      y += Math.max(0, 1 - sp * 2.2) * 2
      if (sp >= 1) a.mode = 'idle'
    }

    // respiration
    const br = Math.sin(now * 2.6 + a.phase)
    sy += br * 0.035
    sx -= br * 0.015
    sz -= br * 0.015

    // petit saut de temps en temps
    if (!this.reduced && a.mode === 'idle' && now > a.hopAt) {
      a.hopT0 = now
      a.hopAt = now + rnd(4, 10)
    }
    const hp = (now - a.hopT0) / 0.4
    if (hp >= 0 && hp < 1) {
      y += Math.sin(Math.PI * hp) * 0.22
      const land = Math.sin(hp * Math.PI * 2) * (1 - hp) * 0.15
      sy += land
      sx -= land * 0.5
      sz -= land * 0.5
    }

    // tourne la tête vers le loup, et tremble quand il est tout près
    const wolf = this.wolf.mover.pos
    const dx = wolf.x - pos.x
    const dz = wolf.z - pos.z
    const close = Math.hypot(dx, dz) < 1.1
    if (now > a.turnAt) {
      a.yawTarget = rnd(-0.6, 0.6)
      a.turnAt = now + rnd(3, 7)
    }
    a.yaw = towards(a.yaw, a.yawTarget, 1 - Math.exp(-dt * 6))
    const look = Math.max(-0.6, Math.min(0.6, wrap(Math.atan2(dx, dz) - a.yaw)))
    r.head.rotation.y = towards(r.head.rotation.y, look, 1 - Math.exp(-dt * 7))
    r.head.rotation.x = Math.sin(now * 8 + a.phase) * 0.05
    if (close) {
      x += Math.sin(now * 48 + a.phase) * 0.014
      wide = 1.25
    }
    r.ears.forEach((ear, i) => {
      ear.rotation.x = Math.max(0, Math.sin(now * 1.7 + a.phase + i) - 0.9) * 5
    })

    // de temps en temps, un mouton bêle tout seul (jamais deux à la fois)
    if (a.mode === 'idle' && now > a.bleatAt) {
      a.bleatAt = now + rnd(6, 15)
      if (now - this.lastChatter > 0.9 && this.opts.sound()) {
        this.lastChatter = now
        this.bleat(a)
      }
    }
    // en bêlant : tête levée, bouche grande ouverte qui tremble, corps qui vibre
    const bl = (now - a.bleatT0) / a.bleatLen
    if (bl >= 0 && bl < 1) {
      const open = Math.sin(Math.PI * Math.min(1, bl * 1.3))
      r.head.rotation.x -= 0.4 * open
      r.mouth.scale.set(1, 0.18 + open * (0.95 + Math.sin(now * 70) * 0.15), 1)
      x += Math.sin(now * 60) * 0.008 * open
    } else {
      r.mouth.scale.set(1, 0.18, 1)
    }

    // réaction (poussé, ou coincé) : il vacille, yeux écarquillés
    const rp = (now - a.reactT0) / 0.55
    r.body.rotation.z = rp >= 0 && rp < 1 ? Math.sin(rp * 26) * 0.28 * (1 - rp) : 0
    if (rp >= 0 && rp < 1) wide = 1.45

    // le ballon : gonfle, tremble, s'élève… et éclate
    if (a.mode === 'inflate') {
      const ip = (now - a.t0) / INFLATE
      if (ip >= 1) {
        this.burst(a, now)
        return
      }
      if (ip > 0) {
        const e = Math.pow(ip, 0.8)
        const s = 1 + 0.9 * e
        const wob = 0.11 * e * Math.sin(now * 40 + a.phase)
        sx = s * (1 + wob)
        sy = s * (1 - wob) * (1 + 0.12 * e)
        sz = s * (1 + wob * 0.5)
        y += 0.38 * e
        wide = 1 + 0.7 * e
        r.legs.forEach((l) => l.scale.set(1, 1 - 0.85 * e, 1))
        r.wool.color.setRGB(1, 1 - 0.3 * e, 1 - 0.12 * e)
      }
    }

    r.root.position.set(x, y, pos.z)
    r.root.rotation.y = a.yaw
    r.body.scale.set(sx, sy, sz)
    const shut = this.blink(now, a) && a.mode !== 'inflate' ? 0.12 : wide
    r.eyes.forEach((e) => e.scale.set(wide, shut, wide))
  }

  private burst(a: SheepActor, now: number) {
    a.mode = 'gone'
    const r = a.rig
    r.root.updateWorldMatrix(true, true)
    const center = new THREE.Vector3()
    r.body.getWorldPosition(center)
    this.resetPose(a)
    r.root.visible = false

    for (let i = 0; i < 16; i++) {
      const dir = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize()
      this.spawn(this.puffs, center, dir.multiplyScalar(rnd(2.2, 4.4)).add(new THREE.Vector3(0, 1.2, 0)), rnd(0.55, 0.85), rnd(0.8, 1.6))
    }
    for (let i = 0; i < 22; i++) {
      const dir = new THREE.Vector3(rnd(-1, 1), rnd(0.2, 1.4), rnd(-1, 1))
      this.spawn(this.confetti, center, dir.multiplyScalar(rnd(2, 4)), rnd(1.1, 1.7), 1)
    }
    const ring = this.rings.find((rg) => !rg.active) ?? this.rings[0]
    ring.active = true
    ring.t0 = now
    ring.obj.position.copy(center)
    ring.obj.visible = true
    this.shakeT0 = now
    this.shakeAmp = 0.1
    this.opts.sound()?.pop()
  }

  private spawn(pool: Bit[], origin: THREE.Vector3, vel: THREE.Vector3, life: number, size: number) {
    let bit = pool.find((b) => !b.active)
    if (!bit) bit = pool.reduce((old, b) => (b.t0 < old.t0 ? b : old))
    bit.active = true
    bit.t0 = this.now
    bit.life = life
    bit.size = size
    bit.vel.copy(vel)
    bit.spin.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14))
    bit.obj.position.copy(origin)
    bit.obj.visible = true
  }

  private updateParticles(now: number, dt: number) {
    this.puffs.forEach((b) => {
      if (!b.active) return
      const age = (now - b.t0) / b.life
      if (age >= 1) {
        b.active = false
        b.obj.visible = false
        return
      }
      b.vel.y -= 5 * dt
      b.vel.multiplyScalar(Math.pow(0.2, dt))
      b.obj.position.addScaledVector(b.vel, dt)
      b.obj.scale.setScalar(b.size * (1 - age * age) * (age < 0.1 ? age * 10 : 1))
    })
    this.confetti.forEach((b) => {
      if (!b.active) return
      const age = (now - b.t0) / b.life
      if (age >= 1 || b.obj.position.y < 0.05) {
        b.active = false
        b.obj.visible = false
        return
      }
      b.vel.y -= 3.2 * dt
      b.vel.multiplyScalar(Math.pow(0.12, dt))
      b.obj.position.addScaledVector(b.vel, dt)
      b.obj.position.x += Math.sin(now * 6 + b.spin.x) * 0.006
      b.obj.rotation.x += b.spin.x * dt
      b.obj.rotation.y += b.spin.y * dt
      b.obj.rotation.z += b.spin.z * dt
    })
    this.rings.forEach((rg) => {
      if (!rg.active) return
      const p = (now - rg.t0) / 0.32
      if (p >= 1) {
        rg.active = false
        rg.obj.visible = false
        return
      }
      rg.obj.quaternion.copy(this.camera.quaternion)
      rg.obj.scale.setScalar(0.4 + ease(p) * 2.2)
      ;(rg.obj.material as THREE.MeshBasicMaterial).opacity = 1 - p
    })
  }

  private updateWobbles(now: number) {
    this.wobbles = this.wobbles.filter(({ obj, t0 }) => {
      const p = (now - t0) / 0.4
      if (p >= 1) {
        obj.scale.setScalar(1)
        obj.rotation.z = 0
        return false
      }
      const k = Math.sin(p * Math.PI * 4) * (1 - p)
      obj.scale.set(1 + k * 0.08, 1 - k * 0.12, 1 + k * 0.08)
      obj.rotation.z = k * 0.08
      return true
    })
  }

  private celebrate(now: number) {
    this.winAt = -1
    this.wolf.cheerT0 = now
    this.wolf.yawTarget = 0
    for (let i = 0; i < 120; i++) {
      const from = new THREE.Vector3(rnd(-4, 4), rnd(5, 8), rnd(-4, 4))
      this.spawn(this.confetti, from, new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.5, 0.5), rnd(-0.6, 0.6)), rnd(2.4, 3.6), 1)
    }
    this.opts.sound()?.win()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.opts.sound()?.setAmbience(false)
    this.resizeObserver.disconnect()
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry)
        ;(Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => materials.add(m))
      }
    })
    geometries.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    this.kit.dispose()
    this.sky.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}

/** WebGL 2 disponible ? (sinon : un message, pas de jeu) */
export function supportsWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}
