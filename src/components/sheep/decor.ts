import * as THREE from 'three'
import { ToonKit, at } from './toon'

/**
 * Le décor de la ferme autour du plateau : prairie, collines, grange, moulin, arbres, bottes
 * de foin, mare, clôture, poules, fleurs, nuages et soleil. Tout est placé une fois pour
 * toutes (hasard à graine fixe) ; seuls le moulin, les nuages et les poules bougent.
 * Repère : le plateau est centré à l'origine, le sol en y = 0, la caméra côté +z.
 */

/** hasard reproductible : le décor est le même à chaque visite */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** zones déjà occupées (plateau, grange, moulin, mare…) : pas de fleur ni de touffe dessus */
const BUSY: [number, number, number][] = [
  [0, 0, 5.4],
  [-6.4, -5.6, 2.3],
  [6.6, -5.8, 1.3],
  [-7.2, 3.4, 2],
]
const busy = (x: number, z: number) => BUSY.some(([bx, bz, r]) => (x - bx) ** 2 + (z - bz) ** 2 < r * r)

export function buildFarm(kit: ToonKit, scene: THREE.Scene) {
  const rand = seeded(7)
  const farm = new THREE.Group()
  scene.add(farm)

  // ── sol et collines ──
  const ground = new THREE.Mesh(new THREE.CircleGeometry(70, 64), kit.mat('#58d23a'))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  farm.add(ground)
  ;[
    [-24, -30, 14, '#2fbf4a'],
    [-4, -36, 16, '#43d35c'],
    [18, -31, 13, '#29b544'],
    [34, -22, 11, '#3fcf55'],
    [-38, -18, 11, '#36c94f'],
  ].forEach(([x, z, r, c]) => {
    const hill = kit.mesh(kit.sphere(1, 32), c as string, 0.012)
    hill.scale.set(r as number, (r as number) * 0.42, (r as number) * 0.8)
    hill.position.set(x as number, -1, z as number)
    hill.castShadow = false
    farm.add(hill)
  })

  // ── la grange ──
  const barn = at(new THREE.Group(), -6.4, 0, -5.6)
  barn.rotation.y = 0.38
  farm.add(barn)
  barn.add(at(kit.mesh(kit.box(2.6, 1.8, 2.2, 0.06), '#ff3344', 0.035), 0, 0.9, 0))
  const gable = new THREE.Shape()
  gable.moveTo(-1.3, 0)
  gable.lineTo(1.3, 0)
  gable.lineTo(0, 1)
  gable.closePath()
  const gableGeo = new THREE.ExtrudeGeometry(gable, { depth: 2.2, bevelEnabled: false })
  gableGeo.translate(0, 0, -1.1)
  barn.add(at(kit.mesh(gableGeo, '#ff3344', 0), 0, 1.8, 0))
  ;[-1, 1].forEach((s) => {
    const roof = at(kit.mesh(kit.box(1.75, 0.14, 2.5, 0.05), '#a3203a', 0.03), s * 0.66, 2.32, 0)
    roof.rotation.z = -s * 0.66
    barn.add(roof)
  })
  // porte à croisillon blanc, lucarne pleine de foin
  barn.add(at(kit.mesh(kit.box(1.1, 1.25, 0.06, 0.02), '#c4142c', 0.02), 0, 0.63, 1.11))
  ;[0.62, -0.62].forEach((a) => {
    const bar = at(kit.mesh(kit.box(1.5, 0.1, 0.04, 0.02), '#ffffff', 0.012), 0, 0.63, 1.15)
    bar.rotation.z = a * 1.4
    barn.add(bar)
  })
  barn.add(at(kit.mesh(kit.box(1.24, 1.38, 0.03, 0.02), '#ffffff', 0.012), 0, 0.63, 1.105))
  barn.add(at(kit.mesh(kit.box(0.6, 0.45, 0.05, 0.02), '#ffd23f', 0.015), 0, 2.15, 1.12))

  // ── le moulin ──
  const mill = at(new THREE.Group(), 6.6, 0, -5.8)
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
    arm.add(at(kit.mesh(kit.box(0.34, 1.25, 0.04, 0.02), '#ffd23f', 0.015), 0.2, 1.05, 0.02))
    blades.add(arm)
  }

  // ── arbres ──
  const tree = (x: number, z: number, s: number, pine: boolean) => {
    const t = at(new THREE.Group(), x, 0, z, s)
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
    const b = at(new THREE.Group(), x, y, z)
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
  bale(-3.9, 0, -4.2, 1.5)

  // ── la mare ──
  const pond = at(kit.mesh(new THREE.CircleGeometry(1.7, 40), '#21c8ff', 0), -7.2, 0.02, 3.4)
  pond.rotation.x = -Math.PI / 2
  pond.scale.set(1.25, 0.85, 1)
  pond.castShadow = false
  farm.add(pond)
  const rim = at(kit.mesh(new THREE.RingGeometry(1.7, 1.95, 40), '#8fe36a', 0), -7.2, 0.025, 3.4)
  rim.rotation.x = -Math.PI / 2
  rim.scale.set(1.25, 0.85, 1)
  farm.add(rim)
  ;[
    [-7.8, 3.0],
    [-6.6, 3.9],
    [-7.0, 2.8],
  ].forEach(([x, z]) => {
    const pad = at(kit.mesh(kit.cylinder(0.24, 0.24, 0.02, 16), '#2eb83a', 0.01), x, 0.04, z)
    farm.add(pad)
  })

  // ── clôture autour du plateau ──
  const R = 4.25
  for (let k = 0; k <= 8; k++) {
    const t = -R + (k * R) / 4
    const posts = [
      [t, -R],
      [t, R],
    ]
    // les coins sont déjà posés par les rangées du fond et de devant
    if (k > 0 && k < 8) posts.push([-R, t], [R, t])
    posts.forEach(([x, z]) => farm.add(at(kit.mesh(kit.box(0.16, 0.72, 0.16, 0.04), '#f2a54a', 0.02), x, 0.36, z)))
  }
  ;[
    [0, -R, 0],
    [0, R, 0],
    [-R, 0, Math.PI / 2],
    [R, 0, Math.PI / 2],
  ].forEach(([x, z, ry]) =>
    [0.32, 0.56].forEach((y) => {
      const rail = at(kit.mesh(kit.box(8.6, 0.09, 0.07, 0.03), '#ffbf6b', 0.016), x, y, z)
      rail.rotation.y = ry
      farm.add(rail)
    })
  )

  // ── poules qui picorent ──
  const chickens = [
    [-4.6, -3.1, 0.6],
    [4.9, -3.4, -0.9],
    [-2.2, 5.3, 2.6],
  ].map(([x, z, ry]) => {
    const c = at(new THREE.Group(), x, 0, z)
    c.rotation.y = ry
    c.add(at(kit.mesh(kit.sphere(0.2, 16), '#ffffff', 0.018), 0, 0.3, 0, [1, 0.9, 1.15]))
    c.add(at(kit.mesh(kit.sphere(0.09, 10), '#ffffff', 0.014), 0, 0.42, -0.2, [0.8, 1.2, 0.8]))
    const head = at(new THREE.Group(), 0, 0.42, 0.16)
    head.add(kit.mesh(kit.sphere(0.11, 14), '#ffffff', 0.016))
    head.add(at(kit.mesh(kit.cone(0.04, 0.09, 8), '#ffb000', 0.008), 0, -0.01, 0.13, [1, 1, 1]).rotateX(Math.PI / 2))
    head.add(at(kit.mesh(kit.sphere(0.045, 8), '#ff2d4b', 0.008), 0, 0.11, 0, [0.6, 1, 1.3]))
    ;[-1, 1].forEach((s) => head.add(at(kit.mesh(kit.sphere(0.018, 6), '#120818', 0), s * 0.07, 0.03, 0.08)))
    c.add(head)
    ;[-0.07, 0.07].forEach((lx) => c.add(at(kit.mesh(kit.cylinder(0.015, 0.015, 0.14, 6), '#ffb000', 0), lx, 0.07, 0)))
    farm.add(c)
    return { head, phase: rand() * 10 }
  })

  // ── fleurs et touffes d'herbe (instanciées, sans contour) ──
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3()
  const place = (count: number, rMin: number, rMax: number, each: (i: number, x: number, z: number) => void) => {
    let n = 0
    while (n < count) {
      const a = rand() * Math.PI * 2
      const r = rMin + Math.sqrt(rand()) * (rMax - rMin)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (busy(x, z)) continue
      each(n++, x, z)
    }
  }
  const tufts = new THREE.InstancedMesh(kit.cone(0.08, 0.32, 5), kit.mat('#2aa82e'), 700)
  place(700, 4.6, 26, (i, x, z) => {
    q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4))
    m.compose(p.set(x, 0.13, z), q, s.setScalar(0.7 + rand() * 0.8))
    tufts.setMatrixAt(i, m)
  })
  farm.add(tufts)
  const petals = ['#ff3d7f', '#ffd21f', '#b14dff', '#ffffff', '#ff8a1f', '#2ee6ff']
  const flowers = new THREE.InstancedMesh(kit.sphere(0.075, 8), kit.mat('#ffffff'), 260)
  const stems = new THREE.InstancedMesh(kit.cylinder(0.012, 0.012, 0.22, 4), kit.mat('#1f9a2a'), 260)
  const c = new THREE.Color()
  place(260, 4.7, 18, (i, x, z) => {
    const h = 0.18 + rand() * 0.12
    m.compose(p.set(x, h, z), q.identity(), s.setScalar(0.8 + rand() * 0.6))
    flowers.setMatrixAt(i, m)
    flowers.setColorAt(i, c.set(petals[Math.floor(rand() * petals.length)]))
    m.compose(p.set(x, h / 2, z), q, s.set(1, h / 0.22, 1))
    stems.setMatrixAt(i, m)
  })
  farm.add(flowers, stems)

  // ── ciel : soleil et nuages ──
  const sun = at(new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), new THREE.MeshBasicMaterial({ color: '#ffe23f', fog: false })), -16, 16, -34)
  farm.add(sun)
  const halo = at(new THREE.Mesh(new THREE.CircleGeometry(3.4, 32), new THREE.MeshBasicMaterial({ color: '#fff6a8', transparent: true, opacity: 0.5, fog: false })), -16, 16, -34.5)
  farm.add(halo)
  const clouds = [
    [-14, 9, -20, 1.4],
    [-2, 10.5, -26, 1.8],
    [9, 8.6, -18, 1.2],
    [22, 10, -24, 1.6],
    [-26, 11, -28, 1.7],
  ].map(([x, y, z, k]) => {
    const cloud = at(new THREE.Group(), x, y, z, k)
    ;[
      [0, 0, 0, 1],
      [-0.95, -0.2, 0.1, 0.72],
      [0.95, -0.15, 0, 0.78],
      [0.4, 0.5, -0.1, 0.7],
      [-0.45, 0.35, 0, 0.62],
    ].forEach(([cx, cy, cz, r]) => {
      const puff = kit.mesh(kit.sphere(r, 16), '#ffffff', 0.05)
      puff.castShadow = false
      cloud.add(at(puff, cx, cy, cz))
    })
    farm.add(cloud)
    return { cloud, x0: x, speed: 0.25 + rand() * 0.25 }
  })

  return {
    update(now: number) {
      blades.rotation.z = -now * 0.9
      clouds.forEach(({ cloud, x0, speed }) => {
        cloud.position.x = ((x0 + now * speed + 40) % 80) - 40
      })
      chickens.forEach(({ head, phase }) => {
        // picore par à-coups
        const t = (now + phase) % 2.4
        head.rotation.x = t < 0.5 ? Math.abs(Math.sin(t * Math.PI * 4)) * 0.9 : 0
        head.rotation.y = t >= 0.5 ? Math.sin((now + phase) * 1.3) * 0.5 : 0
      })
    },
  }
}
