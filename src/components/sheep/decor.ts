import * as THREE from 'three'
import { ToonKit, at } from './toon'

/**
 * Le décor du premier niveau, la ferme : grange, moulin, arbres, bottes de foin, mare, poules,
 * fleurs. Il s'écarte selon la taille du plateau, avec un hasard à graine fixe ; seuls le
 * moulin et les poules bougent. La lucarne jaune et la porte de la grange servent au passage
 * secret : elles sont renvoyées à part. Le sol, les collines et le ciel sont communs (sky.ts).
 * Repère : le plateau est centré à l'origine du groupe, le sol en y = 0, la caméra côté +z.
 */

/** hasard reproductible : le décor est le même à chaque visite */
export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** demi-largeur et demi-profondeur du plateau du premier niveau, pour lequel le décor a été composé */
const BASE = 3.5

/** un animal qu'on peut cliquer pour rien, juste pour rire */
export interface Critter {
  root: THREE.Object3D
  /** hauteur de sa voix (1 : moyenne) */
  voice: number
  /** clic : il réagit (et fait son cri) */
  poke: (now: number) => void
}

/** le décor d'un niveau, posé autour de son plateau (centré à l'origine du groupe) */
export interface Farm {
  group: THREE.Group
  /** la lucarne jaune et la porte de la grange (cliquables pour le passage secret), s'il y a une grange */
  window?: THREE.Object3D
  door?: THREE.Object3D
  /** la mare (son clic mène au niveau secret, en local seulement) */
  lake?: THREE.Object3D
  critters: Critter[]
  update: (now: number) => void
  dispose: () => void
}

/** des touffes d'herbe et des fleurs semées autour du plateau, hors des zones occupées */
export function sowMeadow(
  kit: ToonKit,
  group: THREE.Group,
  rand: () => number,
  reach: number,
  busy: (x: number, z: number) => boolean,
  palette: string[],
  track: <T extends { dispose: () => void }>(x: T) => T
) {
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const place = (count: number, rMin: number, rMax: number, each: (i: number, x: number, z: number) => void) => {
    let n = 0
    let tries = 0
    while (n < count && tries++ < count * 20) {
      const a = rand() * Math.PI * 2
      const r = rMin + Math.sqrt(rand()) * (rMax - rMin)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (busy(x, z)) continue
      each(n++, x, z)
    }
    return n
  }
  const tufts = track(new THREE.InstancedMesh(kit.cone(0.08, 0.32, 5), kit.mat('#2aa82e'), 700))
  tufts.count = place(700, reach, reach + 22, (i, x, z) => {
    q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4))
    m.compose(p.set(x, 0.13, z), q, s.setScalar(0.7 + rand() * 0.8))
    tufts.setMatrixAt(i, m)
  })
  group.add(tufts)
  const flowers = track(new THREE.InstancedMesh(kit.sphere(0.075, 8), kit.mat('#ffffff'), 260))
  const stems = track(new THREE.InstancedMesh(kit.cylinder(0.012, 0.012, 0.22, 4), kit.mat('#1f9a2a'), 260))
  const c = new THREE.Color()
  const n = place(260, reach + 0.5, reach + 14, (i, x, z) => {
    const h = 0.18 + rand() * 0.12
    m.compose(p.set(x, h, z), q.identity(), s.setScalar(0.8 + rand() * 0.6))
    flowers.setMatrixAt(i, m)
    flowers.setColorAt(i, c.set(palette[Math.floor(rand() * palette.length)]))
    m.compose(p.set(x, h / 2, z), q, s.set(1, h / 0.22, 1))
    stems.setMatrixAt(i, m)
  })
  flowers.count = n
  stems.count = n
  group.add(flowers, stems)
}

/**
 * `hw`, `hd` : demi-largeur et demi-profondeur du plateau (en cases) ; `pathX` : l'abscisse du
 * chemin du passage secret, qui part du fond du plateau vers le niveau suivant (gardé libre).
 */
export function buildFarm(kit: ToonKit, hw: number, hd: number, pathX: number): Farm {
  const rand = seeded(7)
  const farm = new THREE.Group()
  const own: { dispose: () => void }[] = []
  const track = <T extends { dispose: () => void }>(x: T) => {
    own.push(x)
    return x
  }

  // le décor a été placé autour d'un plateau 7 × 7 : on l'écarte d'autant que le plateau grandit
  const ox = (x: number) => (Math.abs(x) >= BASE ? x + Math.sign(x) * (hw - BASE) : (x * hw) / BASE)
  const oz = (z: number) => (Math.abs(z) >= BASE ? z + Math.sign(z) * (hd - BASE) : (z * hd) / BASE)

  /** zones déjà occupées (grange, moulin, mare) : pas de fleur ni de touffe dessus ; le plateau aussi */
  const busyZones: [number, number, number][] = [
    [ox(-5.9), oz(-5.7), 2.3],
    [ox(6.6), oz(-5.8), 1.3],
    [ox(-7.2), oz(3.4), 2],
  ]
  const busy = (x: number, z: number) =>
    (Math.abs(x) < hw + 1.3 && Math.abs(z) < hd + 1.3) ||
    // le chemin vers le niveau suivant, et le niveau suivant lui-même, plus loin au nord
    (Math.abs(x - pathX) < 1.8 && z < -hd) ||
    z < -hd - 12 ||
    busyZones.some(([bx, bz, r]) => (x - bx) ** 2 + (z - bz) ** 2 < r * r)

  // ── la grange ──
  const barn = at(new THREE.Group(), ox(-5.9), 0, oz(-5.7))
  barn.rotation.y = 0.38
  farm.add(barn)
  barn.add(at(kit.mesh(kit.box(2.6, 1.8, 2.2, 0.06), '#ff3344', 0.035), 0, 0.9, 0))
  const gable = new THREE.Shape()
  gable.moveTo(-1.3, 0)
  gable.lineTo(1.3, 0)
  gable.lineTo(0, 1)
  gable.closePath()
  const gableGeo = track(new THREE.ExtrudeGeometry(gable, { depth: 2.2, bevelEnabled: false }))
  gableGeo.translate(0, 0, -1.1)
  barn.add(at(kit.mesh(gableGeo, '#ff3344', 0), 0, 1.8, 0))
  ;[-1, 1].forEach((s) => {
    const roof = at(kit.mesh(kit.box(1.75, 0.14, 2.5, 0.05), '#a3203a', 0.03), s * 0.66, 2.32, 0)
    roof.rotation.z = -s * 0.66
    barn.add(roof)
  })
  // la porte à croisillon blanc (un seul objet, pour le clic)
  const door = at(new THREE.Group(), 0, 0.63, 1.11)
  door.add(kit.mesh(kit.box(1.1, 1.25, 0.06, 0.02), '#c4142c', 0.02))
  ;[0.62, -0.62].forEach((a) => {
    const bar = at(kit.mesh(kit.box(1.5, 0.1, 0.04, 0.02), '#ffffff', 0.012), 0, 0, 0.04)
    bar.rotation.z = a * 1.4
    door.add(bar)
  })
  door.add(at(kit.mesh(kit.box(1.24, 1.38, 0.03, 0.02), '#ffffff', 0.012), 0, 0, -0.005))
  barn.add(door)
  // la lucarne pleine de foin
  const hayloft = at(new THREE.Group(), 0, 2.15, 1.12)
  hayloft.add(kit.mesh(kit.box(0.6, 0.45, 0.05, 0.02), '#ffd23f', 0.015))
  barn.add(hayloft)

  // ── le moulin ──
  const mill = at(new THREE.Group(), ox(6.6), 0, oz(-5.8))
  farm.add(mill)
  mill.add(at(kit.mesh(kit.cylinder(0.55, 0.9, 3.2, 20), '#fff1d6', 0.03), 0, 1.6, 0))
  mill.add(at(kit.mesh(kit.cone(0.8, 0.95, 20), '#ff4d4d', 0.03), 0, 3.65, 0))
  mill.add(at(kit.mesh(kit.box(0.4, 0.55, 0.05, 0.02), '#4a9bff', 0.012), 0, 1.4, 0.74))
  const blades = at(new THREE.Group(), 0, 3.15, 0.72)
  mill.add(blades)
  blades.add(kit.mesh(kit.sphere(0.17, 14), '#8a4513', 0.015))
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group()
    arm.rotation.z = (i * Math.PI) / 2
    arm.add(at(kit.mesh(kit.box(0.08, 1.7, 0.06, 0.02), '#8a4513', 0.012), 0, 0.85, 0))
    arm.add(at(kit.mesh(kit.box(0.34, 1.25, 0.04, 0.02), '#f5c400', 0.015), 0.2, 1.05, 0.02))
    blades.add(arm)
  }

  // ── arbres ──
  const tree = (x: number, z: number, s: number, pine: boolean) => {
    const t = at(new THREE.Group(), ox(x), 0, oz(z), s)
    t.add(at(kit.mesh(kit.cylinder(0.12, 0.17, 0.9, 10), '#8a4513', 0.025), 0, 0.45, 0))
    if (pine) {
      ;[
        [0.95, 1.1, 1.1],
        [0.75, 0.95, 1.7],
        [0.5, 0.8, 2.25],
      ].forEach(([r, h, y]) => t.add(at(kit.mesh(kit.cone(r, h, 16), '#12a63f', 0.03), 0, y, 0)))
    } else {
      ;[
        [0, 1.45, 0, 0.72, '#22c443'],
        [-0.38, 1.2, 0.1, 0.5, '#36d655'],
        [0.4, 1.25, -0.05, 0.52, '#2ccf4c'],
        [0.05, 1.95, -0.05, 0.48, '#4ee26a'],
      ].forEach(([cx, cy, cz, r, c]) => t.add(at(kit.mesh(kit.sphere(r as number, 18), c as string, 0.03), cx as number, cy as number, cz as number)))
      // quelques pommes rouges
      ;[
        [0.4, 1.55, 0.45],
        [-0.3, 1.35, 0.5],
        [0.1, 1.85, 0.42],
      ].forEach(([ax, ay, az]) => t.add(at(kit.mesh(kit.sphere(0.07, 10), '#ff2d4b', 0.012), ax, ay, az)))
    }
    farm.add(t)
  }
  tree(-9.4, -2.2, 1.15, false)
  tree(-10.5, -8.5, 1.3, true)
  tree(-3.2, -9.6, 1.05, false)
  tree(2.6, -10.4, 1.25, true)
  tree(10.2, -1.8, 1.1, false)
  tree(10.8, -9.2, 1.35, true)
  tree(-9.6, 5.8, 1, true)
  tree(9.6, 5.2, 1.15, false)
  tree(-13.5, 1.8, 1.4, false)
  tree(14, 1.5, 1.3, true)

  // ── bottes de foin ──
  const bale = (x: number, y: number, z: number, ry: number) => {
    const b = at(new THREE.Group(), ox(x), y, oz(z))
    b.rotation.y = ry
    const roll = kit.mesh(kit.cylinder(0.45, 0.45, 0.85, 22), '#ffcf3a', 0.025)
    roll.rotation.z = Math.PI / 2
    b.add(at(roll, 0, 0.45, 0))
    ;[-0.2, 0.2].forEach((dx) => {
      const strap = kit.mesh(kit.cylinder(0.46, 0.46, 0.05, 22), '#c97a12', 0)
      strap.rotation.z = Math.PI / 2
      b.add(at(strap, dx, 0.45, 0))
    })
    farm.add(b)
  }
  bale(-5.6, 0, 0.6, 0.3)
  bale(-5.9, 0, 1.75, -0.2)
  bale(-5.75, 0.82, 1.15, 0.1)
  bale(5.8, 0, 1.4, 1.2)
  bale(-3.9, 0, -4.6, 1.5)

  // ── la mare ──
  const pondX = ox(-7.2)
  const pondZ = oz(3.4)
  const pond = at(kit.mesh(track(new THREE.CircleGeometry(1.7, 40)), '#21c8ff', 0), pondX, 0.02, pondZ)
  pond.rotation.x = -Math.PI / 2
  pond.scale.set(1.25, 0.85, 1)
  pond.castShadow = false
  farm.add(pond)
  const rim = at(kit.mesh(track(new THREE.RingGeometry(1.7, 1.95, 40)), '#8fe36a', 0), pondX, 0.025, pondZ)
  rim.rotation.x = -Math.PI / 2
  rim.scale.set(1.25, 0.85, 1)
  farm.add(rim)
  ;[
    [-0.6, -0.4],
    [0.6, 0.5],
    [0.2, -0.6],
  ].forEach(([dx, dz]) => farm.add(at(kit.mesh(kit.cylinder(0.24, 0.24, 0.02, 16), '#2eb83a', 0.01), pondX + dx, 0.04, pondZ + dz)))

  // ── poules qui picorent ──
  const chickens = [
    [-4.6, -3.1, 0.6],
    [4.9, -3.4, -0.9],
    [-2.2, 5.3, 2.6],
  ].map(([x, z, ry]) => {
    const c = at(new THREE.Group(), ox(x), 0, oz(z))
    c.rotation.y = ry
    c.add(at(kit.mesh(kit.sphere(0.2, 16), '#ffffff', 0.018), 0, 0.3, 0, [1, 0.9, 1.15]))
    c.add(at(kit.mesh(kit.sphere(0.09, 10), '#ffffff', 0.014), 0, 0.42, -0.2, [0.8, 1.2, 0.8]))
    const head = at(new THREE.Group(), 0, 0.42, 0.16)
    head.add(kit.mesh(kit.sphere(0.11, 14), '#ffffff', 0.016))
    head.add(at(kit.mesh(kit.cone(0.04, 0.09, 8), '#ffb000', 0.008), 0, -0.01, 0.13).rotateX(Math.PI / 2))
    head.add(at(kit.mesh(kit.sphere(0.045, 8), '#ff2d4b', 0.008), 0, 0.11, 0, [0.6, 1, 1.3]))
    ;[-1, 1].forEach((s) => head.add(at(kit.mesh(kit.sphere(0.018, 6), '#120818', 0), s * 0.07, 0.03, 0.08)))
    c.add(head)
    ;[-0.07, 0.07].forEach((lx) => c.add(at(kit.mesh(kit.cylinder(0.015, 0.015, 0.14, 6), '#ffb000', 0), lx, 0.07, 0)))
    farm.add(c)
    return { head, phase: rand() * 10 }
  })

  // ── fleurs et touffes d'herbe (instanciées, sans contour) ──
  sowMeadow(kit, farm, rand, Math.max(hw, hd), busy, ['#ff3d7f', '#ffd21f', '#b14dff', '#ffffff', '#ff8a1f', '#2ee6ff'], track)

  return {
    group: farm,
    window: hayloft,
    door,
    lake: pond,
    critters: [],
    update(now: number) {
      blades.rotation.z = -now * 0.9
      chickens.forEach(({ head, phase }) => {
        // picore par à-coups
        const t = (now + phase) % 2.4
        head.rotation.x = t < 0.5 ? Math.abs(Math.sin(t * Math.PI * 4)) * 0.9 : 0
        head.rotation.y = t >= 0.5 ? Math.sin((now + phase) * 1.3) * 0.5 : 0
      })
    },
    dispose() {
      farm.removeFromParent()
      own.forEach((x) => x.dispose())
    },
  }
}
