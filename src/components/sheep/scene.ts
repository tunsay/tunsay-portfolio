import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Cell, Dir, EXIT_X, GameState, Outcome, SECRETS, SECRET_LEVEL, STEP, initialState, isWall, levelSize, sleepersOf } from './level'
import { ToonKit, at } from './toon'
import { buildBrute, buildSheep, buildUfo, buildWolf, BruteRig, SheepRig, UfoRig, WolfRig } from './models'
import { buildGraveyard } from './graveyard'
import { buildPatchwork } from './patchwork'
import { buildFarm, Critter, Farm } from './decor'
import { buildPasture } from './pasture'
import { Ambience, Sky } from './sky'
import type { FarmSfx } from './sfx'

/**
 * L'énigme en 3D (three.js) : le plateau dans sa ferme, le loup et les moutons, en cel shading.
 * La logique (level.ts) est instantanée ; ici, on ne fait que la mettre en scène. Un pas du
 * loup dure moins de 0,1 s et un nouveau coup repart de la position affichée : jamais d'attente.
 * Le rendu tourne en continu tant que le bloc est à l'écran (les animaux vivent).
 *
 * Chaque niveau est un « écran » : son plateau, sa clôture et son décor, posés dans un même
 * monde. Le niveau suivant est au nord, au bout du chemin qui s'ouvre derrière la barrière du
 * passage secret ; on y passe en faisant glisser la caméra d'un écran à l'autre, à la façon
 * de Link's Awakening, pendant que le ciel change d'ambiance.
 */

/** ce qu'on peut cliquer pour le passage secret */
export type Hotspot = 'window' | 'door' | 'fence'

/**
 * Où en est le passage secret (null : rien à cliquer) : la lucarne, puis la porte, puis la
 * barrière ; « open » : la barrière est ouverte et le chemin tracé.
 */
export type SecretStage = 'window' | 'door' | 'fence' | 'open' | null

export interface SheepSceneOptions {
  /** les bruitages, s'ils existent déjà (créés au premier geste du visiteur) */
  sound: () => FarmSfx | null
  /** clic sur la lucarne, la porte ou la barrière (seulement quand ils sont cliquables) */
  onPick: (spot: Hotspot) => void
}

const BOARD_Y = 0.3
/** durées (s) : pas du loup, mouton poussé, gonflement avant l'éclatement, écart entre deux vagues */
const MOVE = 0.085
const PUSH = 0.1
const INFLATE = 0.48
const WAVE_GAP = 0.14
/** le chemin du passage secret : ses cases (y = -1 à -PATH) mènent à la case de départ du niveau suivant */
const PATH = 14
/** défilement d'un écran à l'autre, et pas du loup qui le traverse tout seul */
const SLIDE = 1.5
const WALK_STEP = 0.11

/** l'ambiance de chaque niveau (le dernier sert pour les suivants) */
const AMBIENCES: Ambience[] = ['day', 'dusk', 'night', 'day']
const ambienceOf = (level: number) => AMBIENCES[Math.min(level, AMBIENCES.length - 1)]

const ease = (p: number) => 1 - Math.pow(1 - p, 3)
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2)
const clamp01 = (p: number) => Math.min(1, Math.max(0, p))
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const towards = (from: number, to: number, k: number) => from + wrap(to - from) * k
const yawOf = (dir: Dir) => Math.atan2(STEP[dir][0], STEP[dir][1])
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

  get busy() {
    return this.t0 >= 0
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
  /** traversée d'un écran à l'autre : les cases restantes, et l'heure du prochain pas */
  walk: THREE.Vector3[]
  walkAt: number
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
  /** il dort (tête basse, yeux fermés, des « Z » qui s'envolent) jusqu'à ce qu'on le cogne */
  asleep: boolean
  zs: THREE.Sprite[]
}

/** une étape du trajet du gros mouton : d'un point à un autre, avec un saut */
interface Leg {
  from: THREE.Vector3
  to: THREE.Vector3
  t0: number
  dur: number
  hop: number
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

/** une barrière sur gonds, qui pivote d'un angle à un autre */
interface Swing {
  obj: THREE.Object3D
  from: number
  to: number
  t0: number
  dur: number
  /** bruit de bois à la fin du mouvement */
  clack: boolean
}

/** un écran de jeu : plateau, clôture, barrières et décor d'un niveau, posés à `origin` */
interface Stage {
  level: number
  origin: THREE.Vector3
  hw: number
  hd: number
  group: THREE.Group
  farm: Farm
  crates: Map<string, THREE.Object3D>
  /** la barrière du passage secret (au fond), s'il y a un niveau après */
  gate: THREE.Group | null
  /** le chemin qui en part, caché tant qu'elle est fermée : une travée par case */
  path: THREE.Group[]
  pathT0: number
  /** la barrière d'entrée (devant), par où arrive le loup du niveau précédent */
  entry: THREE.Group | null
  geometries: THREE.BufferGeometry[]
}

const CONFETTI = ['#ff3d7f', '#ffd21f', '#2ee6ff', '#7cff4f', '#b14dff', '#ff8a1f']

export class SheepScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 140)
  private camBase = new THREE.Vector3()
  /** ce que regarde la caméra (le lointain et le soleil le suivent) */
  private camTarget = new THREE.Vector3()
  private slide: { from: THREE.Vector3; fromTarget: THREE.Vector3; t0: number } | null = null
  private kit = new ToonKit()
  private sky: Sky
  private stage!: Stage
  /** l'écran qu'on vient de quitter : gardé le temps d'un niveau (on le voit encore au bord) */
  private previous: Stage | null = null
  private wolf!: WolfActor
  private sheep: SheepActor[] = []
  /** les moutons de l'écran quitté, retirés à la fin du défilement */
  private leaving: SheepActor[] = []
  private swings: Swing[] = []
  private wobbles: { obj: THREE.Object3D; t0: number }[] = []
  private arrow = new THREE.Group()
  /** le carré rouge (2 × 2 cases, en haut à gauche) où tourner pour appeler l'OVNI, et sa flèche qui tourne */
  private spinHint = new THREE.Group()
  private spinTurn = new THREE.Group()
  private ufo!: UfoRig
  /** l'enlèvement par l'OVNI en cours : il emporte le loup et le dépose au niveau suivant */
  private zTexture = this.makeZ()
  /** le gros mouton furieux de la crypte, sa scène, l'étoile où disparaît le loup, et les étoiles qui tournent autour de sa tête à l'atterrissage */
  private bullyRig!: BruteRig
  private bully: {
    t0: number
    next: GameState
    legs: Leg[]
    tArrive: number
    tImpact: number
    tSwap: number
    tEnd: number
    /** du gros mouton vers le loup */
    dir: THREE.Vector3
    launch: THREE.Vector3
    start: THREE.Vector3
    swapped: boolean
    cues: Set<string>
    /** la porte de la crypte (sur gonds), et les points devant et derrière elle */
    lair: THREE.Object3D | null
    inside: THREE.Vector3
    outFront: THREE.Vector3
  } | null = null
  private twinkle!: THREE.Sprite
  /** les onomatopées : « ! » quand il voit le loup, « BAFF ! » au coup de poing */
  private bang!: THREE.Sprite
  private baff!: THREE.Sprite
  private dizzy = new THREE.Group()
  private dizzyT0 = -10
  private abduction: {
    t0: number
    from: Stage
    next: GameState
    pickup: THREE.Vector3
    start: THREE.Vector3
    swapped: boolean
    cues: Set<string>
  } | null = null
  private secret: SecretStage = null
  /** flèche, curseur et objets cliquables visibles (une fois la bergerie vide) */
  private guided = false
  private pickable = new Set<Hotspot>()
  private pulses: { obj: THREE.Object3D; t0: number }[] = []
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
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

    this.sky = new Sky(this.scene, this.kit)
    this.buildWolf()
    this.buildParticles()
    this.buildArrow()
    this.buildSpinHint()
    this.buildBully()
    this.ufo = buildUfo(this.kit)
    this.scene.add(this.ufo.root)
    this.loadLevel(state)

    const canvas = this.renderer.domElement
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerdown', this.onPointerDown)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(host)
    this.resize()
  }

  private get now() {
    return performance.now() / 1000
  }

  /** le centre d'une case d'un écran, en mètres (ligne 0 au fond, côté -z) */
  private cellOf(stage: Stage, c: Cell, out = new THREE.Vector3()) {
    return out.set(c.x + 0.5 - stage.hw, BOARD_Y, c.y + 0.5 - stage.hd).add(stage.origin)
  }

  private cell(c: Cell, out = new THREE.Vector3()) {
    return this.cellOf(this.stage, c, out)
  }

  // ── les écrans ───────────────────────────────────

  /**
   * Installe directement le niveau de `state` (début de partie, retour au menu) : un seul
   * écran, à l'origine, dans son ambiance ; loup à son départ avec un « pouf », moutons qui
   * tombent du ciel. Les moutons déjà éclatés dans `state` existent quand même (un retour en
   * arrière les ramène).
   */
  loadLevel(state: GameState) {
    this.winAt = -1
    this.slide = null
    this.swings = []
    this.wobbles = []
    this.disposeStage(this.previous)
    this.previous = null
    this.disposeStage(this.stage)
    this.dropSheep(this.leaving)
    this.leaving = []
    this.stage = this.buildStage(state.level, new THREE.Vector3())
    this.setSecret(null)
    this.showSpinHint(false)
    this.abduction = null
    this.ufo.root.visible = false
    this.bully = null
    this.bullyRig.root.visible = false
    this.twinkle.visible = false
    this.bang.visible = false
    this.baff.visible = false
    this.dizzyT0 = -10
    this.sky.set(ambienceOf(state.level))

    this.dropSheep(this.sheep)
    this.sheep = this.buildSheep(initialState(state.level), this.now + 0.25)
    if (state.moves) this.restore(state)

    const w = this.wolf
    w.mover.place(this.cell(state.wolf))
    w.poofT0 = this.now
    w.walk = []
    w.cheerT0 = -10
    w.yaw = w.yawTarget = 0
    this.resize()
  }

  /**
   * Le loup est au bout du chemin : le niveau suivant se construit au nord, sa barrière
   * d'entrée ouverte ; la caméra glisse d'un écran à l'autre pendant que le loup finit le
   * chemin tout seul jusqu'à son point de départ, puis la barrière se referme derrière lui.
   */
  travel(next: GameState) {
    const now = this.now
    const from = this.stage
    // la case de départ du niveau suivant prolonge le chemin, une case après sa dernière
    const startAt = this.cellOf(from, { x: EXIT_X, y: -PATH - 1 })
    const { width, height } = levelSize(next.level)
    const origin = startAt.clone().sub(new THREE.Vector3(next.wolf.x + 0.5 - width / 2, BOARD_Y, next.wolf.y + 0.5 - height / 2))
    this.disposeStage(this.previous)
    this.previous = from
    this.stage = this.buildStage(next.level, origin, next.wolf.x)
    this.setSecret(null, false)
    this.showSpinHint(false)

    this.dropSheep(this.leaving)
    this.leaving = this.sheep
    this.sheep = this.buildSheep(next, now + SLIDE * 0.8)

    // le loup finit le chemin, case par case
    const w = this.wolf
    const fromY = Math.round(w.mover.to.z - from.origin.z - 0.5 + from.hd)
    w.walk = []
    for (let y = fromY - 1; y >= -PATH - 1; y--) w.walk.push(this.cellOf(from, { x: EXIT_X, y }))
    w.walkAt = now + 0.05
    w.yawTarget = Math.PI
    w.lastInput = now

    this.slide = { from: this.camBase.clone(), fromTarget: this.camTarget.clone(), t0: now }
    this.sky.fadeTo(ambienceOf(next.level))
    this.frame3d()
  }

  /**
   * Cinq tours sur soi-même : un OVNI descend, aspire le loup dans son rayon et file dans le
   * ciel ; la caméra le suit vers les étoiles, la nuit tombe, et au-dessus du niveau suivant
   * l'OVNI redescend déposer le loup à son point de départ avant de repartir.
   */
  abduct(next: GameState) {
    const now = this.now
    this.setSecret(null, false)
    this.showSpinHint(false)
    this.slide = null
    this.winAt = -1
    const w = this.wolf
    w.walk = []
    this.abduction = { t0: now, from: this.stage, next, pickup: w.mover.to.clone(), start: new THREE.Vector3(), swapped: false, cues: new Set() }
    this.ufo.root.visible = true
    this.ufo.root.position.copy(w.mover.to).add(new THREE.Vector3(0, 14, 0))
    this.opts.sound()?.ufo()
    this.frame3d()
  }

  /** la caméra levée vers le ciel, au-dessus d'un écran (pendant le voyage en OVNI) */
  private skyLook(stage: Stage, position: THREE.Vector3, target: THREE.Vector3) {
    this.framing(stage, position, target)
    position.y += 2
    target.y += 10
    target.z -= 6
  }

  private updateAbduction(now: number) {
    const ab = this.abduction
    if (!ab) return
    const e = now - ab.t0
    const u = this.ufo
    const wolf = this.wolf.rig.root
    const hover = 3.6
    const once = (cue: string, fn: () => void) => {
      if (!ab.cues.has(cue)) {
        ab.cues.add(cue)
        fn()
      }
    }
    // la soucoupe tourne, tangue, et ses feux changent de couleur
    u.saucer.rotation.y = now * 2.5
    u.saucer.rotation.z = Math.sin(now * 3) * 0.08
    u.alien.rotation.y = -now * 2.5 + Math.sin(now * 2) * 0.5
    u.lights.forEach((l, i) => (l.material as THREE.MeshBasicMaterial).color.setHSL((now * 0.8 + i / 10) % 1, 1, 0.6))
    const beam = (on: number) => {
      u.beam.scale.set(1, hover - 0.1, 1)
      ;(u.beam.material as THREE.MeshBasicMaterial).opacity = 0.42 * clamp01(on)
    }
    const camFrom = new THREE.Vector3()
    const camFromTarget = new THREE.Vector3()
    const camTo = new THREE.Vector3()
    const camToTarget = new THREE.Vector3()

    if (e >= 2) {
      once('night', () => this.sky.fadeTo(ambienceOf(ab.next.level)))
      this.sky.progress(clamp01((e - 2) / 2))
    }

    if (!ab.swapped) {
      const p = ab.pickup
      if (e < 1) {
        // l'OVNI descend au-dessus du loup
        u.root.position.set(p.x, p.y + 14 - (14 - hover) * ease(e), p.z)
        beam(0)
      } else if (e < 2) {
        // le rayon : le loup s'élève en tournoyant et rapetisse
        once('beam', () => this.opts.sound()?.beam(1))
        const k = e - 1
        u.root.position.set(p.x, p.y + hover, p.z)
        beam(k * 5)
        wolf.position.y = p.y + (hover - 0.5) * ease(k)
        wolf.rotation.y += k * 0.6
        wolf.scale.setScalar(Math.max(0.05, 1 - 0.7 * k))
      } else {
        // il file vers le ciel ; la caméra lève les yeux
        const k = clamp01((e - 2) / 0.8)
        beam(1 - k * 4)
        wolf.scale.setScalar(0.001)
        u.root.position.set(p.x + k * 4, p.y + hover + ease(k) * 14, p.z - k * 3)
        this.framing(ab.from, camFrom, camFromTarget)
        this.skyLook(ab.from, camTo, camToTarget)
        this.camBase.lerpVectors(camFrom, camTo, easeInOut(k))
        this.camTarget.lerpVectors(camFromTarget, camToTarget, easeInOut(k))
        if (e >= 2.8) this.swapForAbduction(now)
      }
      return
    }

    // au-dessus du niveau suivant : la caméra redescend, l'OVNI aussi, puis dépose le loup
    const s = ab.start
    const f = e - 2.8
    this.skyLook(this.stage, camFrom, camFromTarget)
    this.framing(this.stage, camTo, camToTarget)
    const c = easeInOut(clamp01(f / 1.3))
    this.camBase.lerpVectors(camFrom, camTo, c)
    this.camTarget.lerpVectors(camFromTarget, camToTarget, c)
    if (f < 1.2) {
      u.root.position.set(s.x, s.y + 14 - (14 - hover) * ease(f / 1.2), s.z)
      beam(0)
      wolf.scale.setScalar(0.001)
    } else if (f < 2.1) {
      once('drop', () => this.opts.sound()?.beam(0.9))
      const k = (f - 1.2) / 0.9
      u.root.position.set(s.x, s.y + hover, s.z)
      beam(k * 5)
      wolf.position.y = s.y + (hover - 0.5) * (1 - ease(k))
      wolf.rotation.y += (1 - k) * 0.6
      wolf.scale.setScalar(0.3 + 0.7 * ease(k))
    } else if (f < 2.8) {
      once('leave', () => this.opts.sound()?.ufo())
      const k = (f - 2.1) / 0.7
      beam(1 - k * 4)
      u.root.position.set(s.x + k * 5, s.y + hover + ease(k) * 14, s.z - k * 4)
    } else {
      u.root.visible = false
      beam(0)
      this.abduction = null
    }
  }

  /**
   * Le loup a quitté l'écran par le ciel : le niveau suivant se construit loin de là (hors de
   * vue), avec ses moutons qui tomberont après `sheepDelay` s ; renvoie la case de départ du loup.
   */
  private jumpToStage(next: GameState, now: number, sheepDelay: number) {
    const from = this.stage
    const origin = from.origin.clone().add(new THREE.Vector3(70, 0, -25))
    this.disposeStage(this.previous)
    this.previous = from
    this.previous.farm.dispose()
    this.stage = this.buildStage(next.level, origin)
    this.dropSheep(this.leaving)
    this.leaving = []
    this.dropSheep(this.sheep)
    this.sheep = this.buildSheep(next, now + sheepDelay)
    const start = this.cell(next.wolf)
    this.wolf.mover.place(start)
    this.wolf.yaw = this.wolf.yawTarget = 0
    return start
  }

  /** l'OVNI a quitté l'écran : le loup attend, au-dessus du niveau suivant, d'être déposé */
  private swapForAbduction(now: number) {
    const ab = this.abduction!
    ab.start = this.jumpToStage(ab.next, now, 2.6)
    this.ufo.root.position.copy(ab.start).add(new THREE.Vector3(0, 14, 0))
    ab.swapped = true
  }

  // ── le gros mouton de la crypte ──────────────────

  private buildBully() {
    const rig = buildBrute(this.kit)
    rig.root.scale.setScalar(1.7)
    rig.root.visible = false
    this.scene.add(rig.root)
    this.bullyRig = rig
    this.twinkle = this.sprite(this.drawStar())
    this.bang = this.sprite(this.drawText('!', '#ff2b3d', 96, 128, false))
    this.baff = this.sprite(this.drawText('BAFF !', '#ffd21f', 60, 256, true))
    for (let i = 0; i < 3; i++) this.dizzy.add(at(this.kit.mesh(this.kit.sphere(0.07, 8), '#ffd21f', 0.01), 0, 0, 0))
    this.dizzy.visible = false
    this.scene.add(this.dizzy)
  }

  /** une image plate toujours tournée vers la caméra, dessinée par-dessus le reste */
  private sprite(texture: THREE.Texture) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false, fog: false }))
    s.visible = false
    s.renderOrder = 10
    this.scene.add(s)
    return s
  }

  private drawStar() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff6b0'
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const r = i % 2 ? 9 : 30
      ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r)
    }
    ctx.fill()
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  /** une onomatopée de bande dessinée : grosses lettres cernées de sombre, sur une explosion blanche */
  private drawText(text: string, color: string, size: number, width: number, burst: boolean) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = 128
    const ctx = canvas.getContext('2d')!
    if (burst) {
      ctx.beginPath()
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2
        const r = i % 2 ? 0.62 : 0.98
        ctx.lineTo(width / 2 + Math.cos(a) * r * (width / 2 - 4), 64 + Math.sin(a) * r * 60)
      }
      ctx.closePath()
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.lineWidth = 6
      ctx.strokeStyle = '#21102c'
      ctx.stroke()
    }
    ctx.font = `900 ${size}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = size * 0.2
    ctx.strokeStyle = '#21102c'
    ctx.strokeText(text, width / 2, 68)
    ctx.fillStyle = color
    ctx.fillText(text, width / 2, 68)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  /**
   * Les cinq dormeurs sont réveillés : la crypte tremble, la porte s'ouvre, un gros mouton
   * bagarreur sort, debout sur ses pattes, regarde à gauche, à droite… voit le loup, s'énerve,
   * et vient droit sur lui par le plus court chemin (entre les caisses et les moutons). Il se
   * met en garde, fait tourner son bras en moulinet et l'envoie d'un uppercut valdinguer dans
   * le ciel, comme un légionnaire dans Astérix ; le loup retombe au niveau secret. Tout est
   * joué d'avance ; renvoie la durée (s).
   */
  charge(next: GameState) {
    const now = this.now
    const s = this.stage
    const level = s.level
    const { width, height } = levelSize(level)
    const w = this.wolf
    w.walk = []
    const wx = Math.round(w.mover.to.x - s.origin.x - 0.5 + s.hw)
    const wy = Math.round(w.mover.to.z - s.origin.z - 0.5 + s.hd)
    const sheepAt = new Set(
      this.sheep
        .filter((a) => a.mode !== 'gone')
        .map((a) => `${Math.round(a.mover.to.x - s.origin.x - 0.5 + s.hw)},${Math.round(a.mover.to.z - s.origin.z - 0.5 + s.hd)}`)
    )
    const free = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < width && y < height && !isWall(level, x, y) && !sheepAt.has(`${x},${y}`) && !(x === wx && y === wy)

    // le plus court chemin vers le loup : distances depuis les cases qui le touchent
    const dist = new Map<string, number>()
    let front: [number, number][] = []
    Object.values(STEP).forEach(([dx, dy]) => {
      if (free(wx + dx, wy + dy)) {
        dist.set(`${wx + dx},${wy + dy}`, 0)
        front.push([wx + dx, wy + dy])
      }
    })
    while (front.length) {
      const nextFront: [number, number][] = []
      front.forEach(([x, y]) =>
        Object.values(STEP).forEach(([dx, dy]) => {
          const k = `${x + dx},${y + dy}`
          if (free(x + dx, y + dy) && !dist.has(k)) {
            dist.set(k, dist.get(`${x},${y}`)! + 1)
            nextFront.push([x + dx, y + dy])
          }
        })
      )
      front = nextFront
    }
    // la porte de la crypte ; il entre sur le plateau par la rangée du fond, au plus près
    const lair = s.farm.lair ?? null
    const door = new THREE.Vector3()
    lair?.localToWorld(door.set(0.35, 0, 0))
    door.y = 0
    const doorX = door.x - s.origin.x - 0.5 + s.hw
    let entry: [number, number] | null = null
    let bestScore = Infinity
    for (let x = 0; x < width; x++) {
      const d = dist.get(`${x},0`)
      if (d === undefined) continue
      const score = Math.abs(x - doorX) * 1.5 + d
      if (score < bestScore) {
        bestScore = score
        entry = [x, 0]
      }
    }
    /** la case voisine qui rapproche d'un pas du loup */
    const downhill = (x: number, y: number) => {
      const here = dist.get(`${x},${y}`)!
      const [dx, dy] = Object.values(STEP).find(([sx, sy]) => dist.get(`${x + sx},${y + sy}`) === here - 1)!
      return [x + dx, y + dy] as [number, number]
    }
    const path: [number, number][] = []
    if (entry) {
      let cell = entry
      path.push(cell)
      while (dist.get(`${cell[0]},${cell[1]}`)! > 0) {
        cell = downhill(cell[0], cell[1])
        path.push(cell)
      }
    } else {
      // le loup est emmuré : le gros mouton saute par-dessus tout, jusqu'à côté de lui
      const ex = Math.max(0, Math.min(width - 1, Math.round(doorX)))
      path.push([ex, 0], [wx, Math.max(0, wy - 1)])
    }

    // le trajet, après la scène devant la crypte : marche jusqu'à la clôture, saut, puis case par case
    const inside = door.clone().add(new THREE.Vector3(0, 0, -0.6))
    const outFront = door.clone().add(new THREE.Vector3(0, 0, 1.3))
    const legs: Leg[] = []
    let t = now + 5
    const add = (from: THREE.Vector3, to: THREE.Vector3, dur: number, hop: number) => {
      legs.push({ from: from.clone(), to: to.clone(), t0: t, dur, hop })
      t += dur
    }
    const fence = this.cellOf(s, { x: path[0][0], y: -1.3 })
    fence.y = 0
    const steps = Math.max(1, Math.round(outFront.distanceTo(fence) / 0.8))
    for (let i = 0; i < steps; i++) {
      add(new THREE.Vector3().lerpVectors(outFront, fence, i / steps), new THREE.Vector3().lerpVectors(outFront, fence, (i + 1) / steps), 0.32, 0.05)
    }
    add(fence, this.cellOf(s, { x: path[0][0], y: path[0][1] }), 0.65, 1.3)
    for (let i = 1; i < path.length; i++) add(this.cellOf(s, { x: path[i - 1][0], y: path[i - 1][1] }), this.cellOf(s, { x: path[i][0], y: path[i][1] }), 0.34, 0.05)
    const last = legs[legs.length - 1].to
    const wolfAt = this.cellOf(s, { x: wx, y: wy })
    const dir = wolfAt.clone().sub(last).setY(0).normalize()

    const tArrive = t
    const tImpact = tArrive + 2.6
    const tSwap = tImpact + 1.7
    this.bully = {
      t0: now,
      next,
      legs,
      tArrive,
      tImpact,
      tSwap,
      tEnd: tSwap + 2.2,
      dir,
      launch: wolfAt,
      start: new THREE.Vector3(),
      swapped: false,
      cues: new Set(),
      lair,
      inside,
      outFront,
    }
    this.setSecret(null, false)
    this.showSpinHint(false)
    this.slide = null
    this.winAt = -1
    this.bullyRig.root.visible = false
    this.bullyRig.root.position.copy(inside)
    return this.bully.tEnd - now
  }

  /** le cri du gros mouton : un « BÊÊÊÊ » grave et furieux */
  private bleatBig() {
    this.opts.sound()?.bleat({ pitch: 0.42, length: 1.1, volume: 1.4 })
  }

  /** pose des bras : chevrons (coudes en dehors, poings aux hanches), garde de boxeur, poings qui tremblent de rage */
  private armPose(arm: number, pose: 'chevron' | 'guard' | 'rage', swing = 0, now = 0) {
    const s = arm === 0 ? -1 : 1
    const { top, mid } = this.bullyRig.arms[arm]
    if (pose === 'chevron') {
      top.rotation.set(swing, 0, s * 0.95)
      mid.rotation.set(0, 0, -s * 1.95)
    } else if (pose === 'guard') {
      top.rotation.set(-1.2 + swing, 0, s * 0.35)
      mid.rotation.set(-1.55, 0, 0)
    } else {
      top.rotation.set(-2.3 + Math.sin(now * 32 + arm) * 0.18, 0, s * 0.4)
      mid.rotation.set(-0.7, 0, 0)
    }
  }

  private updateBully(now: number) {
    const b = this.bully
    if (!b) return
    const r = this.bullyRig
    const once = (cue: string, fn: () => void) => {
      if (!b.cues.has(cue)) {
        b.cues.add(cue)
        fn()
      }
    }
    const sfx = this.opts.sound()
    const wolf = this.wolf
    const wr = wolf.rig.root
    const e = now - b.t0

    if (!b.swapped) {
      const crypt = b.lair?.parent ?? null
      const toWolf = Math.atan2(b.launch.x - r.root.position.x, b.launch.z - r.root.position.z)
      // la crypte tremble, cogne… puis la porte s'ouvre
      if (crypt) {
        const k = e < 1.3 ? 1 - e / 1.3 : 0
        crypt.rotation.z = e < 1.3 ? Math.sin(e * 45) * 0.045 * (0.4 + k) : 0
        crypt.scale.set(1, e < 1.3 ? 1 + Math.abs(Math.sin(e * 22)) * 0.04 : 1, 1)
      }
      ;[0.1, 0.55, 1.0].forEach((at, i) => {
        if (e >= at)
          once(`knock${i}`, () => {
            sfx?.stomp()
            sfx?.wood(1)
            this.shakeT0 = now
            this.shakeAmp = 0.05
          })
      })
      if (b.lair) b.lair.rotation.y = e < 1.3 ? 0 : -1.75 * ease(clamp01((e - 1.3) / 0.35))
      if (e >= 1.3) once('open', () => sfx?.creak())

      const pos = new THREE.Vector3()
      let yaw = 0
      let walking = false
      let bob = 0
      let lean = 0
      let headYaw = 0
      let puff = 1
      let squint = 0.75
      r.root.visible = e >= 1.45
      this.bang.visible = false
      this.baff.visible = false

      if (e < 2.7) {
        // il sort de la crypte, debout, en se dandinant
        pos.lerpVectors(b.inside, b.outFront, clamp01((e - 1.45) / 1.25))
        walking = e >= 1.45
        squint = 1
      } else if (e < 4.1) {
        // il regarde ce qui se passe : à gauche, à droite… et voit le loup
        pos.copy(b.outFront)
        squint = 1
        headYaw = e < 3.1 ? -0.9 * ease((e - 2.7) / 0.4) : e < 3.5 ? -0.9 + 1.8 * ease((e - 3.1) / 0.4) : 0.9 + (wrap(toWolf) - 0.9) * ease(Math.min(1, (e - 3.5) / 0.15))
        if (e >= 3.6) {
          once('bang', () => {
            this.bleatBig()
            this.shakeT0 = now
            this.shakeAmp = 0.06
          })
          const k = clamp01((e - 3.6) / 0.5)
          this.bang.visible = true
          r.head.getWorldPosition(this.bang.position)
          this.bang.position.y += 1.1 + Math.sin(k * Math.PI) * 0.2
          this.bang.scale.setScalar(1.4 * (k < 0.3 ? k / 0.3 : 1))
          squint = 1.35
        }
      } else if (e < 5) {
        // il s'énerve : tape du pied, gonfle le poitrail, poings en l'air, vapeur par les oreilles
        pos.copy(b.outFront)
        yaw = toWolf
        const k = (e - 4.1) / 0.9
        bob = Math.abs(Math.sin(k * Math.PI * 2)) * 0.25
        puff = 1 + Math.sin(k * Math.PI) * 0.15
        if (e >= 4.2) once('stamp1', () => {
          sfx?.stomp()
          sfx?.snort()
          this.steam()
        })
        if (e >= 4.65) once('stamp2', () => {
          sfx?.stomp()
          this.steam()
        })
      } else if (now < b.tArrive) {
        // il vient droit sur le loup
        const i = b.legs.findIndex((l) => now < l.t0 + l.dur)
        const leg = b.legs[Math.max(0, i)]
        const k = clamp01((now - leg.t0) / leg.dur)
        pos.lerpVectors(leg.from, leg.to, k)
        pos.y += leg.hop * Math.sin(Math.PI * k)
        const dx = leg.to.x - leg.from.x
        const dz = leg.to.z - leg.from.z
        yaw = Math.abs(dx) + Math.abs(dz) > 0.01 ? Math.atan2(dx, dz) : toWolf
        walking = leg.hop < 0.5
        lean = 0.12
        b.legs.forEach((l, n) => {
          if (now >= l.t0 + l.dur && n <= i)
            once(`step${n}`, () => {
              sfx?.stomp()
              this.shakeT0 = now
              this.shakeAmp = 0.04
            })
        })
      } else {
        pos.copy(b.legs[b.legs.length - 1].to)
        yaw = Math.atan2(b.dir.x, b.dir.z)
        const g = now - b.tArrive
        if (g < 1.4) {
          // la garde : poings levés, il sautille comme un boxeur
          bob = Math.abs(Math.sin(g * 9)) * 0.08
          lean = 0.1
          if (g >= 0.3) once('guard', () => sfx?.snort())
        } else if (now < b.tImpact - 0.15) {
          // il prend son élan : le bras droit tourne en moulinet
          lean = -0.18
          pos.addScaledVector(b.dir, -0.15)
          if (g >= 1.45) once('whirl1', () => sfx?.swoosh())
          if (g >= 1.85) once('whirl2', () => sfx?.swoosh())
        } else if (now < b.tImpact) {
          // l'uppercut
          lean = 0.35
          pos.addScaledVector(b.dir, 0.25)
        } else {
          // le choc ; il garde le poing en l'air, puis se redresse, fier de lui
          const k = clamp01((now - b.tImpact) / 0.6)
          lean = 0.35 * (1 - k)
          pos.addScaledVector(b.dir, 0.25 * (1 - k))
          once('proud', () => this.bleatBig())
        }
      }

      r.root.position.set(pos.x, pos.y + bob, pos.z)
      r.root.rotation.y = towards(r.root.rotation.y, yaw, 0.25)
      r.body.rotation.x = lean
      r.chest.scale.setScalar(puff)
      r.head.rotation.y = headYaw
      r.eyes.forEach((eye) => eye.scale.set(squint, squint, squint))
      // les jambes : pas lourds en marchant, campé en garde
      const phase = now * 9
      const g = now - b.tArrive
      r.legs.forEach((leg, i) => {
        const p = phase + i * Math.PI
        leg.top.rotation.x = walking ? Math.sin(p) * 0.55 : g >= 0 ? -0.25 : 0
        leg.mid.rotation.x = walking ? Math.max(0, Math.sin(p + Math.PI / 2)) * 0.8 : g >= 0 ? 0.45 : 0
      })
      if (walking) {
        r.root.position.y += Math.abs(Math.sin(phase)) * 0.06
        r.body.rotation.z = Math.sin(phase) * 0.06
      } else r.body.rotation.z = 0
      // les bras
      if (e >= 4.1 && e < 5) {
        this.armPose(0, 'rage', 0, now)
        this.armPose(1, 'rage', 0, now)
      } else if (now >= b.tArrive) {
        this.armPose(0, 'guard', Math.sin(g * 9) * 0.1)
        const right = this.bullyRig.arms[1]
        if (g < 1.4) this.armPose(1, 'guard', Math.sin(g * 9 + 1) * 0.1)
        else if (now < b.tImpact - 0.15) {
          // moulinet
          right.top.rotation.set(-(g - 1.4) * 16, 0, 0.3)
          right.mid.rotation.set(0, 0, 0)
        } else if (now < b.tImpact + 0.9) {
          // uppercut, et le poing reste en l'air
          const k = clamp01((now - (b.tImpact - 0.15)) / 0.15)
          right.top.rotation.set(0.7 - 3.4 * k, 0, 0.12)
          right.mid.rotation.set(-0.25, 0, 0)
        } else this.armPose(1, 'chevron')
        if (now >= b.tImpact + 0.9) this.armPose(0, 'chevron')
      } else {
        this.armPose(0, 'chevron', walking ? -Math.sin(phase) * 0.3 : 0)
        this.armPose(1, 'chevron', walking ? Math.sin(phase) * 0.3 : 0)
      }

      // le loup le regarde venir, et tremble
      if (now < b.tImpact) {
        if (e >= 3.6) {
          wolf.yawTarget = Math.atan2(r.root.position.x - wolf.mover.pos.x, r.root.position.z - wolf.mover.pos.z)
          wr.position.x += Math.sin(now * 55) * 0.02
        }
        wolf.lastInput = now
      }
    }

    // ── le vol du loup, comme un légionnaire dans Astérix ──
    if (now >= b.tImpact && !b.swapped) {
      once('bonk', () => {
        sfx?.bonk()
        sfx?.whistle(1.35)
        this.shakeT0 = now
        this.shakeAmp = 0.2
        this.sky.fadeTo(ambienceOf(b.next.level))
        for (let i = 0; i < 10; i++) {
          const v = new THREE.Vector3(rnd(-1, 1), rnd(0.3, 1.2), rnd(-1, 1)).multiplyScalar(rnd(2, 3.5))
          this.spawn(this.confetti, b.launch, v, rnd(0.8, 1.2), 1)
        }
      })
      const f = now - b.tImpact
      // « BAFF ! » au point d'impact
      const bk = f / 0.8
      this.baff.visible = bk < 1
      if (this.baff.visible) {
        this.baff.position.copy(b.launch).add(new THREE.Vector3(0, 1.3, 0))
        const pop = bk < 0.2 ? bk / 0.2 : 1
        this.baff.scale.set(2.6 * pop, 1.3 * pop, 1)
        this.baff.material.rotation = -0.15 + Math.sin(bk * 20) * 0.04 * (1 - bk)
        this.baff.material.opacity = bk > 0.7 ? (1 - bk) / 0.3 : 1
      }
      const p = b.launch.clone().addScaledVector(b.dir, 5 * f)
      p.y += 17 * f - 3 * f * f
      wr.position.copy(p)
      wr.rotation.set(f * 13, wolf.yaw + f * 9, f * 7)
      wr.scale.setScalar(Math.max(0.05, 1 - 0.55 * (f / 1.7)))
      // tout là-haut, il disparaît dans un éclat d'étoile
      const tw = (f - 1.3) / 0.4
      this.twinkle.visible = tw > 0 && tw < 1
      if (this.twinkle.visible) {
        wr.scale.setScalar(0.001)
        this.twinkle.position.copy(b.launch.clone().addScaledVector(b.dir, 5 * 1.3)).setY(b.launch.y + 17 * 1.3 - 3 * 1.69)
        this.twinkle.scale.setScalar(Math.sin(tw * Math.PI) * 1.6)
        this.twinkle.material.rotation = tw * 3
      }
      // la caméra lève les yeux vers le ciel
      const from = new THREE.Vector3()
      const fromT = new THREE.Vector3()
      const to = new THREE.Vector3()
      const toT = new THREE.Vector3()
      this.framing(this.stage, from, fromT)
      this.skyLook(this.stage, to, toT)
      const c = easeInOut(clamp01((f - 0.3) / 1.3))
      this.camBase.lerpVectors(from, to, c)
      this.camTarget.lerpVectors(fromT, toT, c)
      this.sky.progress(clamp01(f / 3.6))
      if (now >= b.tSwap) {
        this.twinkle.visible = false
        this.baff.visible = false
        b.start = this.jumpToStage(b.next, now, 1.7)
        r.root.visible = false
        b.swapped = true
        sfx?.fall(1.25)
      }
      return
    }

    // ── il retombe au niveau secret ──
    if (b.swapped) {
      const g = now - b.tSwap
      this.sky.progress(clamp01((g + 1.7) / 3.6))
      const from = new THREE.Vector3()
      const fromT = new THREE.Vector3()
      const to = new THREE.Vector3()
      const toT = new THREE.Vector3()
      this.skyLook(this.stage, from, fromT)
      this.framing(this.stage, to, toT)
      const c = easeInOut(clamp01(g / 1.3))
      this.camBase.lerpVectors(from, to, c)
      this.camTarget.lerpVectors(fromT, toT, c)
      if (g < 1.3) {
        const k = g / 1.3
        wr.position.set(b.start.x, b.start.y + 14 * (1 - k * k), b.start.z)
        wr.rotation.set((1 - k) * 9, wolf.yaw + (1 - k) * 6, 0)
        wr.scale.setScalar(1)
      } else {
        once('land', () => {
          sfx?.bump()
          sfx?.stomp()
          wolf.moveT0 = now
          wolf.lastInput = now
          this.dizzyT0 = now
          this.shakeT0 = now
          this.shakeAmp = 0.12
          for (let i = 0; i < 12; i++) {
            const v = new THREE.Vector3(rnd(-1, 1), rnd(0.2, 0.6), rnd(-1, 1)).multiplyScalar(rnd(1.5, 3))
            this.spawn(this.puffs, b.start.clone().setY(b.start.y + 0.1), v, rnd(0.4, 0.7), rnd(0.5, 1))
          }
        })
      }
      if (now >= b.tEnd) this.bully = null
    }
  }

  /** la colère : des jets de vapeur par les deux oreilles */
  private steam() {
    this.bullyRig.ears.forEach((ear) => {
      const at = new THREE.Vector3()
      ear.getWorldPosition(at)
      for (let i = 0; i < 4; i++) {
        const v = new THREE.Vector3(rnd(-0.6, 0.6), rnd(2, 3.2), rnd(-0.6, 0.6))
        this.spawn(this.puffs, at, v, rnd(0.45, 0.7), rnd(0.5, 0.9))
      }
    })
  }

  /** des étoiles tournent autour de la tête du loup sonné */
  private updateDizzy(now: number) {
    const k = (now - this.dizzyT0) / 1.8
    this.dizzy.visible = k >= 0 && k < 1
    if (!this.dizzy.visible) return
    const head = this.wolf.rig.root.position
    this.dizzy.position.set(head.x, head.y + 0.95, head.z)
    this.dizzy.children.forEach((star, i) => {
      const a = now * 6 + (i * Math.PI * 2) / 3
      star.position.set(Math.cos(a) * 0.32, Math.sin(a * 2) * 0.05, Math.sin(a) * 0.32)
    })
  }

  private buildStage(level: number, origin: THREE.Vector3, entryX?: number): Stage {
    const { width, height } = levelSize(level)
    const group = new THREE.Group()
    group.position.copy(origin)
    this.scene.add(group)
    const stage: Stage = {
      level,
      origin: origin.clone(),
      hw: width / 2,
      hd: height / 2,
      group,
      farm: null as unknown as Farm,
      crates: new Map(),
      gate: null,
      path: [],
      pathT0: -1,
      entry: null,
      geometries: [],
    }
    this.buildBoard(stage, entryX)
    const pathX = EXIT_X + 0.5 - stage.hw
    stage.farm =
      level === 0
        ? buildFarm(this.kit, stage.hw, stage.hd, pathX)
        : level === 1
          ? buildPasture(this.kit, stage.hw, stage.hd, entryX === undefined ? 0 : entryX + 0.5 - stage.hw)
          : level === SECRET_LEVEL
            ? buildPatchwork(this.kit, stage.hw, stage.hd)
            : buildGraveyard(this.kit, stage.hw, stage.hd)
    group.add(stage.farm.group)
    return stage
  }

  private disposeStage(stage: Stage | null | undefined) {
    if (!stage) return
    stage.farm.dispose()
    stage.group.removeFromParent()
    stage.geometries.forEach((g) => g.dispose())
  }

  private buildBoard(stage: Stage, entryX?: number) {
    const kit = this.kit
    const g = stage.group
    const width = stage.hw * 2
    const height = stage.hd * 2
    // socle de terre, damier d'herbe, caisses à croisillon
    g.add(at(kit.mesh(kit.box(width + 0.7, 0.26, height + 0.7, 0.1), '#a85a22', 0.035), 0, 0.13, 0))
    const planks = this.plankGeometry()
    stage.geometries.push(planks)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const px = x + 0.5 - stage.hw
        const pz = y + 0.5 - stage.hd
        const wall = isWall(stage.level, x, y)
        const color = wall ? '#6e3814' : (x + y) % 2 ? '#4fcf38' : '#7ee84a'
        const tile = at(kit.mesh(kit.box(0.97, 0.08, 0.97, 0.02), color, 0), px, BOARD_Y - 0.04, pz)
        tile.castShadow = false
        g.add(tile)
        if (wall) {
          const crate = at(new THREE.Group(), px, BOARD_Y, pz)
          crate.add(at(kit.mesh(kit.box(0.84, 0.6, 0.84, 0.05), '#e0892e', 0.025), 0, 0.3, 0))
          crate.add(at(kit.mesh(planks, '#8a4513', 0), 0, 0.3, 0))
          g.add(crate)
          stage.crates.set(`${x},${y}`, crate)
        }
      }
    }
    // la barrière du passage secret n'existe qu'au niveau de la grange
    this.buildFence(stage, SECRETS[stage.level] === 'barn', entryX)
  }

  /**
   * La clôture autour du plateau, un poteau à chaque bord de case. Au fond, s'il y a un niveau
   * après, la travée au-dessus de la 4e colonne est une barrière sur gonds (le passage secret),
   * à l'identique des autres, avec son chemin caché ; devant, si on arrive d'un niveau
   * précédent, la travée de la colonne d'arrivée est une barrière d'entrée, ouverte.
   */
  private buildFence(stage: Stage, withGate: boolean, entryX?: number) {
    const kit = this.kit
    const g = stage.group
    const { hw, hd } = stage
    const fx = hw + 0.75
    const fz = hd + 0.75
    const post = (parent: THREE.Object3D, x: number, z: number) => parent.add(at(kit.mesh(kit.box(0.16, 0.72, 0.16, 0.04), '#f2a54a', 0.02), x, 0.36, z))
    const rails = (parent: THREE.Object3D, length: number, x: number, z: number, ry: number) =>
      [0.32, 0.56].forEach((y) => {
        const rail = at(kit.mesh(kit.box(length, 0.09, 0.07, 0.03), '#ffbf6b', 0.016), x, y, z)
        rail.rotation.y = ry
        parent.add(rail)
      })
    const hinged = (x: number, z: number) => {
      const gate = at(new THREE.Group(), x, 0, z)
      rails(gate, 1, 0.5, 0, 0)
      const brace = at(kit.mesh(kit.box(1.02, 0.07, 0.06, 0.02), '#ffbf6b', 0.014), 0.5, 0.44, 0)
      brace.rotation.z = Math.atan2(0.24, 0.9)
      gate.add(brace)
      g.add(gate)
      return gate
    }
    /** une rangée de travées (fond ou devant), sauf celle de la barrière */
    const row = (z: number, skip: number | null) => {
      const ends: [number, number][] = [[-fx, -hw]]
      for (let k = 0; k < hw * 2; k++) ends.push([k - hw, k + 1 - hw])
      ends.push([hw, fx])
      ends.forEach(([a, b]) => {
        if (a !== skip) rails(g, b - a + 0.04, (a + b) / 2, z, 0)
      })
    }

    // côtés : longues lisses ; poteaux aux coins et à chaque bord de case
    ;[-fx, fx].forEach((x) => rails(g, fz * 2 + 0.1, x, 0, Math.PI / 2))
    const xs = [-fx, fx]
    for (let k = 0; k <= hw * 2; k++) xs.push(k - hw)
    xs.forEach((x) => [-fz, fz].forEach((z) => post(g, x, z)))
    for (let k = 0; k <= hd * 2; k++) [-fx, fx].forEach((x) => post(g, x, k - hd))

    const gateLeft = withGate ? EXIT_X - hw : null
    row(-fz, gateLeft)
    const entryLeft = entryX === undefined ? null : entryX - hw
    row(fz, entryLeft)

    if (gateLeft !== null) {
      stage.gate = hinged(gateLeft, -fz)
      // le chemin : une chaussée de terre clôturée, une travée par case, cachée pour l'instant
      for (let k = 1; k <= PATH; k++) {
        const z = -hd + 0.5 - k
        const span = at(new THREE.Group(), gateLeft + 0.5, 0, z)
        span.add(at(kit.mesh(kit.box(1, 0.3, 1.02, 0.04), '#c98a4a', 0.02), 0, 0.15, 0))
        ;[-0.62, 0.62].forEach((x) => {
          post(span, x, 0.5)
          rails(span, 1.04, x, 0, Math.PI / 2)
        })
        span.visible = false
        g.add(span)
        stage.path.push(span)
      }
    }
    if (entryLeft !== null) {
      // ouverte vers le sud : le loup arrive par là, elle se referme derrière lui
      stage.entry = hinged(entryLeft, fz)
      stage.entry.rotation.y = -1.9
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

  private buildWolf() {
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
      walk: [],
      walkAt: 0,
      blinkT0: -10,
      blinkAt: now + 2,
      lookAt: now + 1,
      lookYaw: 0,
    }
  }

  /** les moutons d'un niveau (tous, même ceux déjà éclatés), qui tombent du ciel à partir de `t0` */
  private buildSheep(state: GameState, t0: number) {
    const now = this.now
    const sheep: SheepActor[] = []
    state.sheep.forEach((s, i) => {
      const rig = buildSheep(this.kit)
      this.scene.add(rig.root)
      rig.root.visible = false
      const actor: SheepActor = {
        id: s.id,
        rig,
        mover: new Mover(),
        mode: 'spawn',
        t0: t0 + i * 0.06,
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
        asleep: false,
        zs: [],
      }
      actor.mover.place(this.cell(s))
      sheep[s.id] = actor
    })
    // les dormeurs du niveau s'endorment dès leur arrivée
    sleepersOf(state.level).forEach((id) => sheep[id] && this.sleep(sheep[id]))
    return sheep
  }

  private dropSheep(list: SheepActor[]) {
    list.forEach((a) => {
      a.rig.root.removeFromParent()
      a.rig.wool.dispose()
      a.zs.forEach((z) => z.material.dispose())
    })
  }

  // ── les dormeurs ─────────────────────────────────

  /** ces moutons dorment (les autres non) */
  setSleepers(ids: number[]) {
    this.sheep.forEach((a) => {
      if (ids.includes(a.id)) this.sleep(a)
      else this.wake(a.id, false)
    })
  }

  private sleep(a: SheepActor) {
    if (a.asleep) return
    a.asleep = true
    a.zs = [0, 1].map(() => {
      const z = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.zTexture, transparent: true, depthWrite: false, opacity: 0 }))
      a.rig.root.add(z)
      return z
    })
  }

  /** cogné, il se réveille en sursaut */
  wake(id: number, loud = true) {
    const a = this.sheep[id]
    if (!a || !a.asleep) return
    a.asleep = false
    a.zs.forEach((z) => {
      z.removeFromParent()
      z.material.dispose()
    })
    a.zs = []
    if (!loud) return
    const now = this.now
    a.reactT0 = now
    a.hopT0 = now
    this.bleat(a, { pitch: 1.5, length: 0.35 })
  }

  /** un « Z » dessiné, pour les bulles des dormeurs */
  private makeZ() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.font = 'bold 50px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 7
    ctx.strokeStyle = '#21102c'
    ctx.strokeText('Z', 32, 34)
    ctx.fillStyle = '#ffffff'
    ctx.fillText('Z', 32, 34)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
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

  /**
   * Le carré rouge de 2 × 2 cases et, au-dessus, une flèche circulaire qui tourne dans le sens
   * des aiguilles d'une montre : « fais des tours ici ».
   */
  private buildSpinHint() {
    const red = '#ff1f3d'
    ;[
      [0, -1, 2.1, 0.1],
      [0, 1, 2.1, 0.1],
      [-1, 0, 0.1, 2.1],
      [1, 0, 0.1, 2.1],
    ].forEach(([x, z, w, d]) => this.spinHint.add(at(this.kit.mesh(this.kit.box(w, 0.06, d, 0.02), red, 0.012), x, 0, z)))
    // l'arc part de la droite, passe au fond, à gauche, devant ; sa pointe repart vers la droite :
    // droite → bas → gauche → haut, vu de dessus
    const arc = this.kit.mesh(new THREE.TorusGeometry(0.6, 0.06, 8, 40, Math.PI * 1.5), red, 0.015)
    arc.rotation.x = -Math.PI / 2
    const head = at(this.kit.mesh(this.kit.cone(0.16, 0.3, 12), red, 0.015), 0.6, 0, 0.12)
    head.rotation.x = Math.PI / 2
    this.spinTurn.position.y = 0.9
    this.spinTurn.add(arc, head)
    this.spinHint.add(this.spinTurn)
    this.spinHint.visible = false
    this.scene.add(this.spinHint)
  }

  /** montre (ou cache) le carré rouge de l'OVNI, en haut à gauche du plateau en cours */
  showSpinHint(on: boolean) {
    const s = this.stage
    this.spinHint.position.set(1 - s.hw, BOARD_Y + 0.04, 1 - s.hd).add(s.origin)
    this.spinHint.visible = on
  }

  /** une grosse flèche rouge qui pointe vers le bas, pour guider le passage secret */
  private buildArrow() {
    const red = '#ff1f3d'
    const shaft = at(this.kit.mesh(this.kit.cylinder(0.09, 0.09, 0.55, 14), red, 0.03), 0, 0.55, 0)
    const head = at(this.kit.mesh(this.kit.cone(0.26, 0.42, 18), red, 0.035), 0, 0.12, 0)
    head.rotation.x = Math.PI
    this.arrow.add(shaft, head)
    this.arrow.visible = false
    this.scene.add(this.arrow)
  }

  // ── cadrage ──────────────────────────────────────

  /** où se met la caméra pour un écran : le plateau et sa clôture entiers, vus de trois quarts */
  private framing(stage: Stage, position: THREE.Vector3, target: THREE.Vector3) {
    target.copy(stage.origin).add(new THREE.Vector3(0, BOARD_Y, 0.2))
    const dir = new THREE.Vector3(0, 0.95, 1).normalize()
    const vfov = (this.camera.fov * Math.PI) / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect)
    // en portrait, la clôture peut frôler les bords ; sinon on garde la grange dans le champ
    const halfW = stage.hw + (this.camera.aspect < 0.8 ? 1 : 2.6)
    const dist = Math.max(halfW / Math.tan(hfov / 2), (stage.hd + 2.6) / Math.tan(vfov / 2))
    position.copy(target).addScaledVector(dir, dist)
  }

  private resize() {
    const w = this.host.clientWidth
    const h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    // un peu sous le centre, pour laisser le haut de l'écran aux compteurs
    this.camera.setViewOffset(w, h, 0, -0.07 * h, w, h)
    this.camera.updateProjectionMatrix()
    if (!this.slide && !this.abduction && !this.bully) {
      this.framing(this.stage, this.camBase, this.camTarget)
      this.camera.position.copy(this.camBase)
      this.camera.lookAt(this.camTarget)
    }
    if (!this.raf) this.frame3d()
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
      pan: (a.mover.to.x - this.stage.origin.x) / (this.stage.hw + 1),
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
        const crate = this.stage.crates.get(`${outcome.at.x},${outcome.at.y}`)
        if (crate) this.wobbles.push({ obj: crate, t0: now })
      } else if (outcome.sheep !== undefined) {
        // le mouton coincé proteste (un dormeur, lui, se réveille : voir wake)
        const s = this.sheep[outcome.sheep]
        if (!s.asleep) {
          s.reactT0 = now
          this.bleat(s, { pitch: 1.25, length: 0.3, delay: 0.05 })
        }
      }
      return
    }

    w.mover.go(this.cell(state.wolf), now, MOVE, 0.13)
    w.moveT0 = now
    if (outcome.kind === 'move' || outcome.kind === 'exit') {
      sfx?.step()
      // le loup arrive tout contre un mouton : souvent, il bêle de peur
      const wolfAt = this.cell(state.wolf)
      const scared = this.sheep.find((s) => s.mode === 'idle' && s.mover.to.distanceTo(wolfAt) < 1.05)
      if (scared && now - scared.bleatT0 > 1.2 && Math.random() < 0.65) this.bleat(scared, { pitch: 1.3, length: rnd(0.25, 0.4), delay: 0.04 })
      return
    }

    // poussée : le mouton glisse d'une case et se retourne, outré, vers le loup
    w.pushT0 = now
    const pushed = this.sheep[outcome.sheep]
    pushed.mover.go(this.cell(outcome.to), now, PUSH, 0.07)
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
    const target = this.cell(state.wolf)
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
      const to = this.cell(s)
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

  // ── le passage secret ────────────────────────────

  private spot(name: Hotspot): THREE.Object3D | null {
    const s = this.stage
    return name === 'window' ? s.farm.window ?? null : name === 'door' ? s.farm.door ?? null : s.gate
  }

  /**
   * L'étape du passage secret. `guided` (bergerie vide) : la flèche rouge la montre et le
   * curseur « main » apparaît ; sinon, les clics comptent quand même, sans rien montrer.
   */
  setSecret(stage: SecretStage, guided = this.guided) {
    const s = this.stage
    const can = !!(s.gate && s.farm.window && s.farm.door)
    this.secret = can ? stage : null
    this.guided = guided
    this.pickable = new Set<Hotspot>(
      !can ? [] : stage === 'window' || stage === 'door' ? ['window', 'door'] : stage === 'fence' ? ['window', 'door', 'fence'] : []
    )
    this.arrow.visible = can && guided && stage !== null
    if (s.gate) {
      const open = stage === 'open'
      const target = open ? 1.75 : 0
      if (Math.abs(s.gate.rotation.y - target) > 0.01) {
        if (open) {
          this.swings.push({ obj: s.gate, from: s.gate.rotation.y, to: target, t0: this.now, dur: 0.7, clack: false })
          s.pathT0 = this.now + 0.25
        } else {
          s.gate.rotation.y = 0
          s.pathT0 = -1
          s.path.forEach((p) => (p.visible = false))
        }
      }
    }
    this.renderer.domElement.style.cursor = ''
  }

  private updateSecret(now: number) {
    // les barrières qui pivotent
    this.swings = this.swings.filter((sw) => {
      const p = clamp01((now - sw.t0) / sw.dur)
      sw.obj.rotation.y = sw.from + (sw.to - sw.from) * (sw.clack ? p * p : ease(p))
      if (p >= 1 && sw.clack) this.opts.sound()?.wood(0.7)
      return p < 1
    })
    // le chemin se trace, travée après travée, en sortant de terre
    const s = this.stage
    if (s.pathT0 > 0) {
      s.path.forEach((span, k) => {
        const p = clamp01((now - s.pathT0 - k * 0.07) / 0.3)
        span.visible = p > 0
        span.scale.set(1, Math.max(0.001, p < 1 ? Math.sin(p * Math.PI * 0.75) / Math.sin(Math.PI * 0.75) : 1), 1)
      })
    }
    this.pulses = this.pulses.filter(({ obj, t0 }) => {
      const p = (now - t0) / 0.45
      if (p >= 1) {
        obj.scale.setScalar(1)
        return false
      }
      obj.scale.setScalar(1 + Math.sin(p * Math.PI * 3) * (1 - p) * 0.28)
      return true
    })
    if (!this.arrow.visible || !this.secret) return
    // la flèche flotte au-dessus de sa cible, pointe en bas, et tourne sur elle-même
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), now * 2.2)
    if (this.secret === 'open' || this.secret === 'fence') {
      p.set(EXIT_X + 0.5 - s.hw, 1.25, -s.hd - 0.75).add(s.origin)
    } else if (this.secret === 'window') {
      s.farm.window?.localToWorld(p.set(0, 0.3, 0.25))
    } else if (s.farm.door) {
      // la porte est juste sous la lucarne : la flèche arrive en biais par la droite et pointe
      // le milieu de la porte, sans cacher la lucarne
      s.farm.door.getWorldQuaternion(q)
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.7))
      s.farm.door.localToWorld(p.set(0.3, 0.2, 0.3))
    }
    // elle flotte le long de son axe, et tourne sur elle-même
    const bob = this.reduced ? 0 : Math.abs(Math.sin(now * 4)) * 0.22
    p.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(q), bob)
    this.arrow.position.copy(p)
    this.arrow.quaternion.copy(q).multiply(spin)
    this.arrow.scale.setScalar(1.6)
  }

  /** ce qu'il y a de cliquable sous le pointeur : un objet du passage secret, ou un animal */
  private pickAt(e: PointerEvent): { spot: Hotspot } | { critter: Critter } | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    let best = Infinity
    let found: { spot: Hotspot } | { critter: Critter } | null = null
    this.pickable.forEach((name) => {
      const obj = this.spot(name)
      const hit = obj && this.raycaster.intersectObject(obj, true)[0]
      if (hit && hit.distance < best) {
        best = hit.distance
        found = { spot: name }
      }
    })
    this.stage.farm.critters.forEach((critter) => {
      const hit = this.raycaster.intersectObject(critter.root, true)[0]
      if (hit && hit.distance < best) {
        best = hit.distance
        found = { critter }
      }
    })
    return found
  }

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || this.slide || this.abduction || this.bully) return
    // le curseur « main » sur les animaux, et sur le passage secret seulement une fois révélé
    const hit = this.pickAt(e)
    const show = !!hit && ('critter' in hit || this.guided)
    this.renderer.domElement.style.cursor = show ? 'pointer' : ''
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.slide || this.abduction || this.bully) return
    const hit = this.pickAt(e)
    if (!hit) return
    if ('critter' in hit) {
      hit.critter.poke(this.now)
      this.opts.sound()?.moo(hit.critter.voice)
      return
    }
    const obj = this.spot(hit.spot)
    if (obj) this.pulses.push({ obj, t0: this.now })
    this.opts.onPick(hit.spot)
  }

  // ── animation ────────────────────────────────────

  private frame = () => {
    this.raf = requestAnimationFrame(this.frame)
    this.frame3d()
  }

  private frame3d() {
    const now = this.now
    const dt = Math.min(0.05, now - this.last)
    this.last = now

    // l'ambiance démarre dès que les bruitages existent (premier geste du visiteur), et
    // reprend en revenant sur le bloc (rien tant que le son est coupé hors du bloc)
    const sfx = this.opts.sound()
    // la nuit, des grillons sans vent ; le jour et au crépuscule, le vent et les oiseaux
    const kind = ambienceOf(this.stage.level) === 'night' ? 'night' : 'meadow'
    if (sfx && sfx.ambienceKind !== kind) sfx.setAmbience(true, kind)

    this.updateSlide(now)
    this.stage.farm.update(now)
    if (this.slide) this.previous?.farm.update(now)
    this.updateWolf(now, dt)
    this.updateAbduction(now)
    this.updateBully(now)
    this.updateDizzy(now)
    this.sheep.forEach((s) => this.updateSheep(s, now, dt))
    if (this.spinHint.visible) {
      // la flèche circulaire tourne dans le sens des aiguilles d'une montre, le carré respire
      this.spinTurn.rotation.y = -now * 1.6
      this.spinTurn.position.y = 0.9 + Math.sin(now * 3) * 0.08
      this.spinHint.scale.setScalar(1 + Math.sin(now * 4) * 0.03)
    }
    this.updateWobbles(now)
    this.updateSecret(now)
    this.updateParticles(now, dt)
    if (this.winAt > 0 && now >= this.winAt) this.celebrate(now)
    this.sky.follow(this.camTarget, now)

    // secousse de caméra à chaque éclatement
    const k = 1 - clamp01((now - this.shakeT0) / 0.35)
    this.camera.position.copy(this.camBase)
    if (k > 0 && !this.reduced) {
      const a = this.shakeAmp * k * k
      this.camera.position.x += rnd(-a, a)
      this.camera.position.y += rnd(-a, a)
    }
    this.camera.lookAt(this.camTarget)
    this.renderer.render(this.scene, this.camera)
  }

  /** défilement d'un écran à l'autre : la caméra glisse, le ciel change d'ambiance */
  private updateSlide(now: number) {
    if (!this.slide) return
    const p = clamp01((now - this.slide.t0) / SLIDE)
    const to = new THREE.Vector3()
    const toTarget = new THREE.Vector3()
    this.framing(this.stage, to, toTarget)
    const e = easeInOut(p)
    this.camBase.lerpVectors(this.slide.from, to, e)
    this.camTarget.lerpVectors(this.slide.fromTarget, toTarget, e)
    this.sky.progress(p)
    if (p >= 1) {
      this.slide = null
      this.dropSheep(this.leaving)
      this.leaving = []
      // l'écran quitté est hors champ : son décor s'en va (on garde le bout de chemin)
      this.previous?.farm.dispose()
    }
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
    // traversée : un pas après l'autre jusqu'au départ du niveau suivant, puis la barrière se ferme
    if (w.walk.length && now >= w.walkAt && !w.mover.busy) {
      const next = w.walk.shift()!
      w.mover.go(next, now, WALK_STEP * 0.85, 0.13)
      w.moveT0 = now
      w.lastInput = now
      w.walkAt = now + WALK_STEP
      if (!w.walk.length) {
        this.opts.sound()?.step()
        const entry = this.stage.entry
        if (entry) this.swings.push({ obj: entry, from: entry.rotation.y, to: 0, t0: now + 0.35, dur: 0.45, clack: true })
      } else if (w.walk.length % 2) {
        this.opts.sound()?.step()
      }
    }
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

    // il dort : tête basse, yeux fermés, grosse respiration lente, des « Z » qui s'envolent
    if (a.asleep && a.mode !== 'inflate') {
      const br = Math.sin(now * 1.3 + a.phase)
      r.root.position.set(pos.x, y, pos.z)
      r.root.rotation.y = a.yaw
      r.body.scale.set(1 - br * 0.02, 1 + br * 0.05, 1)
      r.body.rotation.z = 0
      r.head.rotation.set(0.45, 0, 0)
      r.eyes.forEach((e) => e.scale.set(1, 0.1, 1))
      r.mouth.scale.set(1, 0.18, 1)
      a.zs.forEach((z, k) => {
        const t = (now * 0.45 + k * 0.5 + a.phase) % 1
        z.position.set(0.18 + t * 0.25, 0.75 + t * 0.7, 0.2)
        z.scale.setScalar(0.12 + t * 0.18)
        z.material.opacity = Math.sin(Math.PI * t)
      })
      return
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
    const { hw, hd, origin } = this.stage
    for (let i = 0; i < 120; i++) {
      const from = new THREE.Vector3(rnd(-hw - 0.5, hw + 0.5), rnd(5, 8), rnd(-hd - 0.5, hd + 0.5)).add(origin)
      this.spawn(this.confetti, from, new THREE.Vector3(rnd(-0.6, 0.6), rnd(-0.5, 0.5), rnd(-0.6, 0.6)), rnd(2.4, 3.6), 1)
    }
    this.opts.sound()?.win()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.opts.sound()?.setAmbience(false)
    this.resizeObserver.disconnect()
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove)
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown)
    this.disposeStage(this.previous)
    this.disposeStage(this.stage)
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
    this.sky.dispose()
    this.kit.dispose()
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
