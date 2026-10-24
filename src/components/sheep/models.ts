import * as THREE from 'three'
import { ToonKit, at } from './toon'

/**
 * Les deux personnages, modelés en code comme des jouets arrondis. Tournés vers +z.
 * Chaque partie animée a son groupe : `root` (case et orientation), `hop` (sauts),
 * `body` (respiration, gonflement), `head`, les yeux (clignements), la queue…
 */

const FACE = '#3a2547'

/** un œil rond : blanc, pupille, reflet. Son groupe sert aux clignements et aux yeux écarquillés. */
function eye(kit: ToonKit, x: number, y: number, z: number, r: number) {
  const group = at(new THREE.Group(), x, y, z)
  group.add(kit.mesh(kit.sphere(r, 16), '#ffffff', 0.008))
  group.add(at(kit.mesh(kit.sphere(r * 0.55, 12), '#120818', 0), 0, 0, r * 0.62))
  group.add(at(kit.mesh(kit.sphere(r * 0.18, 8), '#ffffff', 0), r * 0.2, r * 0.22, r * 0.98))
  return group
}

// ── le mouton ──────────────────────────────────────

export interface SheepRig {
  root: THREE.Group
  hop: THREE.Group
  body: THREE.Group
  head: THREE.Group
  eyes: THREE.Group[]
  ears: THREE.Group[]
  legs: THREE.Object3D[]
  /** la bouche : une fente fermée, qui s'ouvre en rond pour bêler */
  mouth: THREE.Object3D
  /** laine propre à ce mouton : elle rosit quand il gonfle */
  wool: THREE.MeshToonMaterial
}

const PUFFS: [number, number, number, number][] = [
  [0.22, 0.06, 0.12, 0.15],
  [-0.22, 0.06, 0.12, 0.15],
  [0.24, 0.05, -0.12, 0.15],
  [-0.24, 0.05, -0.12, 0.15],
  [0, 0.2, 0, 0.16],
  [0.13, 0.17, 0.13, 0.13],
  [-0.13, 0.17, 0.13, 0.13],
  [0.13, 0.17, -0.14, 0.13],
  [-0.13, 0.17, -0.14, 0.13],
  [0, 0.05, -0.26, 0.14],
  [0, 0, 0.2, 0.15],
]

export function buildSheep(kit: ToonKit): SheepRig {
  const wool = kit.mat('#ffffff', true)
  const root = new THREE.Group()
  const hop = new THREE.Group()
  root.add(hop)

  const body = at(new THREE.Group(), 0, 0.36, 0)
  hop.add(body)
  body.add(at(kit.mesh(kit.sphere(0.27), wool, 0.02), 0, 0, 0, [1.15, 0.92, 1.05]))
  PUFFS.forEach(([x, y, z, r]) => body.add(at(kit.mesh(kit.sphere(r, 14), wool, 0.018), x, y, z)))

  const head = at(new THREE.Group(), 0, 0.07, 0.27)
  body.add(head)
  head.add(at(kit.mesh(kit.sphere(0.15), FACE, 0.018), 0, 0, 0, [1, 1.06, 0.92]))
  const eyes = [eye(kit, -0.062, 0.03, 0.11, 0.05), eye(kit, 0.062, 0.03, 0.11, 0.05)]
  eyes.forEach((e) => head.add(e))
  // joues roses
  ;[-1, 1].forEach((s) => head.add(at(kit.mesh(kit.sphere(0.028, 10), '#ff6fae', 0), s * 0.09, -0.045, 0.115, [1, 0.6, 0.5])))
  const mouth = at(new THREE.Group(), 0, -0.075, 0.125)
  mouth.add(at(kit.mesh(kit.sphere(0.03, 12), '#c2185b', 0.006), 0, 0, 0, [1.2, 1, 0.5]))
  mouth.scale.set(1, 0.18, 1)
  head.add(mouth)
  // oreilles tombantes
  const ears = [-1, 1].map((s) => {
    const ear = at(new THREE.Group(), s * 0.14, 0.04, -0.01)
    ear.rotation.z = s * -0.5
    ear.add(at(kit.mesh(kit.sphere(0.065, 12), FACE, 0.014), s * 0.05, 0, 0, [1.6, 0.6, 0.9]))
    head.add(ear)
    return ear
  })
  // houppette et petite fleur jaune
  ;[
    [0, 0.14, 0.01, 0.07],
    [-0.06, 0.12, -0.02, 0.055],
    [0.055, 0.125, -0.025, 0.055],
  ].forEach(([x, y, z, r]) => head.add(at(kit.mesh(kit.sphere(r, 12), wool, 0.014), x, y, z)))
  const flower = at(new THREE.Group(), 0.1, 0.14, 0.04)
  flower.rotation.set(0.5, 0, -0.4)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    flower.add(at(kit.mesh(kit.sphere(0.028, 10), '#ffd21f', 0.008), Math.cos(a) * 0.035, 0, Math.sin(a) * 0.035))
  }
  flower.add(at(kit.mesh(kit.sphere(0.022, 10), '#ff7a00', 0), 0, 0.012, 0))
  head.add(flower)

  const legs = [
    [-0.13, 0.12],
    [0.13, 0.12],
    [-0.13, -0.12],
    [0.13, -0.12],
  ].map(([x, z]) => {
    const pivot = at(new THREE.Group(), x, 0.24, z)
    pivot.add(at(kit.mesh(kit.cylinder(0.048, 0.042, 0.24, 10), FACE, 0.014), 0, -0.12, 0))
    hop.add(pivot)
    return pivot
  })

  return { root, hop, body, head, eyes, ears, legs, mouth, wool }
}

// ── le gros mouton bagarreur ───────────────────────

export interface Limb {
  /** l'articulation du haut (épaule, hanche) et celle du milieu (coude, genou) */
  top: THREE.Group
  mid: THREE.Group
}

export interface BruteRig {
  root: THREE.Group
  /** le bassin : il monte et descend à chaque pas, se penche */
  body: THREE.Group
  /** le poitrail (il le gonfle de colère) */
  chest: THREE.Group
  head: THREE.Group
  eyes: THREE.Group[]
  ears: THREE.Group[]
  /** bras gauche puis droit, jambes gauche puis droite */
  arms: Limb[]
  legs: Limb[]
}

/**
 * Le gros mouton furieux de la crypte, debout sur ses pattes arrière comme un bagarreur :
 * gros poitrail de laine, sourcils froncés, bras en chevrons (coudes en dehors, poings vers
 * les hanches). Tourné vers +z ; les membres pendent le long de -y, on les plie par rotation.
 */
export function buildBrute(kit: ToonKit): BruteRig {
  const root = new THREE.Group()
  const body = at(new THREE.Group(), 0, 0.7, 0)
  root.add(body)
  const wool = '#fbf7ee'

  const chest = at(new THREE.Group(), 0, 0.45, 0)
  body.add(chest)
  chest.add(at(kit.mesh(kit.sphere(0.42, 24), wool, 0.024), 0, 0, 0, [1.05, 1.2, 0.85]))
  ;[
    [0.3, 0.25, 0.18],
    [-0.3, 0.25, 0.18],
    [0.36, -0.1, 0.1],
    [-0.36, -0.1, 0.1],
    [0.2, -0.38, 0.15],
    [-0.2, -0.38, 0.15],
    [0, 0.42, 0],
    [0, 0.1, 0.32],
    [0, -0.2, 0.3],
  ].forEach(([x, y, z]) => chest.add(at(kit.mesh(kit.sphere(0.17, 14), wool, 0.018), x, y, z)))

  const head = at(new THREE.Group(), 0, 0.62, 0.06)
  chest.add(head)
  head.add(at(kit.mesh(kit.sphere(0.21, 18), FACE, 0.02), 0, 0, 0.04, [1, 1.1, 0.95]))
  head.add(at(kit.mesh(kit.sphere(0.12, 14), '#5a3f6e', 0.014), 0, -0.1, 0.17, [1.2, 0.8, 0.8]))
  ;[-1, 1].forEach((s) => head.add(at(kit.mesh(kit.sphere(0.022, 8), '#120818', 0), s * 0.05, -0.08, 0.27)))
  const eyes = [eye(kit, -0.08, 0.05, 0.17, 0.06), eye(kit, 0.08, 0.05, 0.17, 0.06)]
  eyes.forEach((e) => head.add(e))
  ;[-1, 1].forEach((s) => {
    const brow = at(kit.mesh(kit.box(0.14, 0.035, 0.035, 0.012), '#120818', 0), s * 0.08, 0.13, 0.21)
    brow.rotation.z = s * 0.5
    head.add(brow)
  })
  ;[
    [0, 0.2, -0.02, 0.1],
    [-0.09, 0.17, -0.04, 0.08],
    [0.09, 0.17, -0.04, 0.08],
  ].forEach(([x, y, z, r]) => head.add(at(kit.mesh(kit.sphere(r, 12), wool, 0.014), x, y, z)))
  const ears = [-1, 1].map((s) => {
    const ear = at(new THREE.Group(), s * 0.2, 0.05, 0)
    ear.rotation.z = s * -0.6
    ear.add(at(kit.mesh(kit.sphere(0.08, 12), FACE, 0.014), s * 0.07, 0, 0, [1.7, 0.6, 0.9]))
    head.add(ear)
    return ear
  })

  /** un membre : segment haut, articulation, segment bas, et au bout un sabot */
  const limb = (parent: THREE.Object3D, x: number, y: number, upper: number, lower: number, r: number, color: string): Limb => {
    const top = at(new THREE.Group(), x, y, 0)
    top.add(at(kit.mesh(kit.cylinder(r, r * 0.9, upper, 10), color, 0.016), 0, -upper / 2, 0))
    const mid = at(new THREE.Group(), 0, -upper, 0)
    mid.add(at(kit.mesh(kit.cylinder(r * 0.9, r * 0.85, lower, 10), FACE, 0.014), 0, -lower / 2, 0))
    mid.add(at(kit.mesh(kit.sphere(r * 1.25, 10), '#1d1424', 0.012), 0, -lower, 0.02, [1, 0.8, 1.15]))
    top.add(mid)
    parent.add(top)
    return { top, mid }
  }
  const arms = [-1, 1].map((s) => limb(chest, s * 0.44, 0.22, 0.3, 0.28, 0.08, wool))
  const legs = [-1, 1].map((s) => limb(body, s * 0.17, 0, 0.3, 0.3, 0.09, wool))

  return { root, body, chest, head, eyes, ears, arms, legs }
}

// ── l'OVNI ─────────────────────────────────────────

export interface UfoRig {
  root: THREE.Group
  /** la soucoupe (elle tangue) */
  saucer: THREE.Group
  lights: THREE.Mesh[]
  /** le rayon tracteur, un cône ouvert sous la soucoupe (sa hauteur se règle avec scale.y) */
  beam: THREE.Mesh
  alien: THREE.Group
}

/** une soucoupe volante cartoon, avec un petit extraterrestre sous la coupole */
export function buildUfo(kit: ToonKit): UfoRig {
  const root = new THREE.Group()
  const saucer = new THREE.Group()
  root.add(saucer)
  saucer.add(at(kit.mesh(kit.sphere(1, 32), '#c9d2e6', 0.04), 0, 0, 0, [1.6, 0.34, 1.6]))
  const rim = kit.mesh(new THREE.TorusGeometry(1.5, 0.09, 10, 48), '#7f88a6', 0.025)
  rim.rotation.x = Math.PI / 2
  saucer.add(rim)
  saucer.add(at(kit.mesh(kit.sphere(0.55, 16), '#6f7896', 0.02), 0, -0.22, 0, [1.2, 0.35, 1.2]))
  const glass = new THREE.MeshToonMaterial({ color: '#8ff7ff', gradientMap: kit.gradient, transparent: true, opacity: 0.45 })
  const alien = at(new THREE.Group(), 0, 0.35, 0)
  alien.add(kit.mesh(kit.sphere(0.24, 16), '#7dff6b', 0.015))
  ;[-1, 1].forEach((s) => {
    const eye = at(kit.mesh(kit.sphere(0.08, 10), '#0d0a16', 0), s * 0.09, 0.03, 0.18, [0.8, 1.2, 0.6])
    eye.rotation.z = s * 0.4
    alien.add(eye)
  })
  ;[-1, 1].forEach((s) => alien.add(at(kit.mesh(kit.cylinder(0.012, 0.012, 0.22, 6), '#7dff6b', 0.008), s * 0.1, 0.28, 0)))
  ;[-1, 1].forEach((s) => alien.add(at(kit.mesh(kit.sphere(0.04, 8), '#ffe14d', 0.006), s * 0.1, 0.4, 0)))
  saucer.add(alien)
  saucer.add(at(new THREE.Mesh(kit.sphere(0.62, 20), glass), 0, 0.25, 0, [1, 0.8, 1]))
  const lights = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2
    const light = at(new THREE.Mesh(kit.sphere(0.09, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), Math.cos(a) * 1.5, -0.02, Math.sin(a) * 1.5)
    saucer.add(light)
    return light
  })
  const beamGeo = new THREE.ConeGeometry(1.3, 1, 32, 1, true)
  beamGeo.translate(0, -0.5, 0)
  const beam = new THREE.Mesh(
    beamGeo,
    new THREE.MeshBasicMaterial({ color: '#9dffde', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })
  )
  beam.position.y = -0.25
  root.add(beam)
  root.visible = false
  return { root, saucer, lights, beam, alien }
}

// ── le loup ────────────────────────────────────────

export interface WolfRig {
  root: THREE.Group
  hop: THREE.Group
  body: THREE.Group
  head: THREE.Group
  eyes: THREE.Group[]
  ears: THREE.Group[]
  tail: THREE.Group
  tongue: THREE.Object3D
  legs: THREE.Group[]
}

const FUR = '#ff7a1a'
const DARK = '#5b2412'
const CREAM = '#fff4dc'

export function buildWolf(kit: ToonKit): WolfRig {
  const root = new THREE.Group()
  const hop = new THREE.Group()
  root.add(hop)

  const body = at(new THREE.Group(), 0, 0.34, 0)
  hop.add(body)
  const torso = kit.mesh(kit.capsule(0.17, 0.26), FUR, 0.022)
  torso.rotation.x = Math.PI / 2
  body.add(torso)
  body.add(at(kit.mesh(kit.sphere(0.15), DARK, 0.016), 0, 0.09, -0.04, [1.02, 0.55, 1.6]))
  body.add(at(kit.mesh(kit.sphere(0.13), CREAM, 0), 0, -0.07, 0.1, [1, 0.8, 1.3]))

  const head = at(new THREE.Group(), 0, 0.2, 0.25)
  body.add(head)
  head.add(at(kit.mesh(kit.sphere(0.2), FUR, 0.022), 0, 0, 0, [1.08, 0.96, 1]))
  head.add(at(kit.mesh(kit.sphere(0.19), DARK, 0.016), 0, 0.075, -0.03, [1.04, 0.62, 0.95]))
  head.add(at(kit.mesh(kit.sphere(0.11), CREAM, 0.016), 0, -0.07, 0.15, [1.05, 0.75, 1.25]))
  head.add(at(kit.mesh(kit.sphere(0.042, 12), '#1a0d14', 0.008), 0, -0.03, 0.29, [1.2, 0.9, 1]))
  ;[-1, 1].forEach((s) => head.add(at(kit.mesh(kit.sphere(0.09, 12), CREAM, 0.014), s * 0.14, -0.07, 0.06, [1, 0.85, 0.9])))
  const eyes = [eye(kit, -0.08, 0.035, 0.155, 0.052), eye(kit, 0.08, 0.035, 0.155, 0.052)]
  eyes.forEach((e) => head.add(e))
  // sourcils de chenapan
  ;[-1, 1].forEach((s) => {
    const brow = at(kit.mesh(kit.box(0.085, 0.022, 0.03, 0.01), '#1a0d14', 0), s * 0.08, 0.1, 0.18)
    brow.rotation.z = s * 0.38
    head.add(brow)
  })
  const ears = [-1, 1].map((s) => {
    const ear = at(new THREE.Group(), s * 0.12, 0.16, -0.03)
    ear.rotation.z = s * -0.32
    ear.add(at(kit.mesh(kit.cone(0.075, 0.2, 12), DARK, 0.016), 0, 0.08, 0))
    ear.add(at(kit.mesh(kit.cone(0.04, 0.12, 10), '#ff8fb3', 0), 0, 0.06, 0.03))
    head.add(ear)
    return ear
  })
  const tongue = at(kit.mesh(kit.sphere(0.045, 12), '#ff4f86', 0.01), 0, -0.13, 0.22, [1, 0.35, 1.4])
  tongue.scale.setScalar(0.0001)
  head.add(tongue)

  const tail = at(new THREE.Group(), 0, 0.06, -0.27)
  tail.rotation.x = -0.7
  tail.add(at(kit.mesh(kit.sphere(0.1), FUR, 0.02), 0, 0, -0.16, [0.8, 0.8, 2]))
  tail.add(at(kit.mesh(kit.sphere(0.075, 14), CREAM, 0.016), 0, 0, -0.33))
  body.add(tail)

  const legs = [
    [-0.1, 0.13],
    [0.1, 0.13],
    [-0.1, -0.13],
    [0.1, -0.13],
  ].map(([x, z]) => {
    const pivot = at(new THREE.Group(), x, 0.24, z)
    pivot.add(at(kit.mesh(kit.cylinder(0.05, 0.045, 0.22, 10), DARK, 0.014), 0, -0.11, 0))
    pivot.add(at(kit.mesh(kit.sphere(0.052, 10), CREAM, 0.012), 0, -0.22, 0.02, [1, 0.6, 1.2]))
    hop.add(pivot)
    return pivot
  })

  return { root, hop, body, head, eyes, ears, tail, tongue, legs }
}
