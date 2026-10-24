import * as THREE from 'three'
import { ToonKit, at } from './toon'
import { Farm, seeded, sowMeadow } from './decor'

/**
 * Le décor du niveau secret, façon tissu et feutrine (un livre d'images cousu main) : collines
 * turquoise aux bords piqués, montagnes pâles, arbres-sucettes rayés, maison au toit de paille
 * orange, moulin aux grandes ailes orange, barrière jaune au fond et palissade de bois devant,
 * fleurs-boutons rouges, et de gros moutons en laine avec des oreilles en boutons.
 */

/** une colline : un dôme et, à sa base, une couture de petits points plus foncés */
function hill(kit: ToonKit, r: number, color: string, stitch: string) {
  const g = new THREE.Group()
  const dome = kit.mesh(kit.sphere(1, 32), color, 0.012)
  dome.scale.set(r, r * 0.55, r * 0.75)
  dome.castShadow = false
  g.add(dome)
  const n = Math.round(r * 9)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    g.add(at(kit.mesh(kit.box(0.35, 0.12, 0.08, 0.02), stitch, 0), Math.cos(a) * r * 0.98, r * 0.12, Math.sin(a) * r * 0.74).rotateY(-a))
  }
  return g
}

/** un arbre-sucette : un bâton et une boule rayée */
function lollipop(kit: ToonKit, h: number) {
  const g = new THREE.Group()
  g.add(at(kit.mesh(kit.cylinder(0.04, 0.05, h, 6), '#2b3b3a', 0.012), 0, h / 2, 0))
  const ball = at(new THREE.Group(), 0, h + 0.35, 0)
  ball.add(kit.mesh(kit.sphere(0.42, 18), '#3cb59a', 0.02))
  ;[-0.18, 0, 0.18].forEach((y) => {
    const band = kit.mesh(new THREE.TorusGeometry(Math.sqrt(0.42 ** 2 - y ** 2), 0.035, 6, 24), '#1f8a72', 0)
    band.rotation.x = Math.PI / 2
    band.position.y = y
    ball.add(band)
  })
  ball.rotation.z = 0.35
  g.add(ball)
  return g
}

/** une fleur-bouton : pétales rouges, cœur orange percé de quatre trous */
function buttonFlower(kit: ToonKit) {
  const g = new THREE.Group()
  g.add(at(kit.mesh(kit.cylinder(0.02, 0.02, 0.5, 5), '#3f8f2a', 0.008), 0, 0.25, 0))
  const head = at(new THREE.Group(), 0, 0.55, 0.02)
  head.rotation.x = -0.9
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    head.add(at(kit.mesh(kit.sphere(0.09, 8), '#e2381f', 0.008), Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0, [1.3, 0.8, 0.35]).rotateZ(a))
  }
  const heart = kit.mesh(kit.cylinder(0.1, 0.1, 0.05, 16), '#ff8a1f', 0.008)
  heart.rotation.x = Math.PI / 2
  head.add(heart)
  ;[
    [-0.035, -0.035],
    [0.035, -0.035],
    [-0.035, 0.035],
    [0.035, 0.035],
  ].forEach(([x, y]) => head.add(at(kit.mesh(kit.sphere(0.015, 6), '#8a3a10', 0), x, y, 0.028)))
  g.add(head)
  return g
}

/** un gros mouton en laine : un cercle festonné, une tête brune et des oreilles en boutons */
function woolly(kit: ToonKit) {
  const g = new THREE.Group()
  const body = at(new THREE.Group(), 0, 0.75, 0)
  body.add(kit.mesh(kit.sphere(0.62, 20), '#fbf7e8', 0.02))
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2
    body.add(at(kit.mesh(kit.sphere(0.16, 10), '#fbf7e8', 0.014), Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0))
  }
  const head = at(new THREE.Group(), -0.35, -0.05, 0.5)
  head.add(at(kit.mesh(kit.box(0.34, 0.42, 0.2, 0.08), '#3a2416', 0.016), 0, -0.1, 0))
  head.add(at(kit.mesh(kit.sphere(0.2, 14), '#fbf7e8', 0.014), 0, 0.15, 0))
  ;[-1, 1].forEach((s) => {
    const ear = kit.mesh(kit.cylinder(0.14, 0.14, 0.05, 16), '#ffc21a', 0.012)
    ear.rotation.x = Math.PI / 2
    ear.position.set(s * 0.26, 0.05, 0)
    head.add(ear)
    ;[0.6, -0.6].forEach((r) => head.add(at(kit.mesh(kit.box(0.14, 0.025, 0.02, 0.005), '#ffffff', 0), s * 0.26, 0.05, 0.03).rotateZ(r)))
  })
  body.add(head)
  g.add(body)
  ;[-0.25, 0.25].forEach((x) => g.add(at(kit.mesh(kit.cylinder(0.05, 0.05, 0.3, 6), '#3a2416', 0.01), x, 0.15, 0)))
  return { g, body }
}

export function buildPatchwork(kit: ToonKit, hw: number, hd: number): Farm {
  const rand = seeded(57)
  const group = new THREE.Group()
  const own: { dispose: () => void }[] = []
  const track = <T extends { dispose: () => void }>(x: T) => {
    own.push(x)
    return x
  }
  const busy = (x: number, z: number) => Math.abs(x) < hw + 1.3 && Math.abs(z) < hd + 1.3

  // ── montagnes pâles et collines cousues, au fond ──
  ;[
    [-12, -(hd + 14), 4.5, 6],
    [-4, -(hd + 17), 5.5, 7.5],
    [5, -(hd + 15), 4, 5.5],
    [13, -(hd + 18), 5, 7],
  ].forEach(([x, z, r, h]) => {
    const m = kit.mesh(kit.cone(r, h, 5), '#9fd4e0', 0.03)
    m.castShadow = false
    group.add(at(m, x, h / 2 - 0.3, z))
    group.add(at(kit.mesh(kit.cone(r * 0.35, h * 0.3, 5), '#e8f6fa', 0), x, h - h * 0.15 - 0.3, z))
  })
  ;[
    [-(hw + 6), -(hd + 6), 5.5, '#2fa89a', '#1d7a70'],
    [hw + 6.5, -(hd + 7), 6, '#36b5a3', '#1f8577'],
    [0, -(hd + 9), 7, '#2a9a8e', '#196d64'],
  ].forEach(([x, z, r, c, st]) => group.add(at(hill(kit, r as number, c as string, st as string), x as number, -0.4, z as number)))

  // une petite troupe de moutons sur la crête du milieu
  ;[-1.2, -0.3, 0.6, 1.5].forEach((x, i) => {
    const m = woolly(kit)
    at(m.g, x, 3.2 + (i % 2) * 0.1, -(hd + 8.5), 0.55)
    m.g.rotation.y = 0.3
    group.add(m.g)
  })

  // ── la maison au toit de paille, à gauche ──
  const house = at(new THREE.Group(), -(hw + 3.2), 0, -(hd + 2.2))
  house.rotation.y = 0.35
  house.add(at(kit.mesh(kit.box(2.4, 1.4, 1.8, 0.05), '#b9874a', 0.03), 0, 0.7, 0))
  ;[-1, 1].forEach((s) => {
    const roof = at(kit.mesh(kit.box(1.6, 0.18, 2.2, 0.06), '#f2a225', 0.03), s * 0.62, 1.85, 0)
    roof.rotation.z = -s * 0.75
    house.add(roof)
  })
  const gable = new THREE.Shape()
  gable.moveTo(-1.2, 0)
  gable.lineTo(1.2, 0)
  gable.lineTo(0, 1.05)
  gable.closePath()
  const gableGeo = track(new THREE.ExtrudeGeometry(gable, { depth: 1.8, bevelEnabled: false }))
  gableGeo.translate(0, 0, -0.9)
  house.add(at(kit.mesh(gableGeo, '#a87640', 0), 0, 1.4, 0))
  house.add(at(kit.mesh(kit.box(0.55, 0.8, 0.05, 0.02), '#6b4422', 0.012), 0.4, 0.4, 0.92))
  house.add(at(kit.mesh(kit.box(0.4, 0.35, 0.05, 0.02), '#ffe08a', 0.012), -0.55, 0.85, 0.92))
  group.add(house)

  // ── le moulin aux grandes ailes orange, à droite ──
  const mill = at(new THREE.Group(), hw + 3.4, 0, -(hd + 2.6))
  mill.add(at(kit.mesh(kit.cylinder(0.75, 1.0, 3.4, 16), '#f3ecdc', 0.03), 0, 1.7, 0))
  mill.add(at(kit.mesh(kit.cone(1.0, 1.0, 16), '#8a5a2b', 0.03), 0, 3.9, 0))
  ;[1.2, 2.3].forEach((y) => mill.add(at(kit.mesh(kit.box(0.28, 0.4, 0.05, 0.02), '#3e5a8a', 0.01), 0, y, 0.92)))
  const sails = at(new THREE.Group(), 0, 3.45, 0.95)
  sails.add(kit.mesh(kit.sphere(0.2, 12), '#d9d4c7', 0.015))
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group()
    arm.rotation.z = (i * Math.PI) / 2 + 0.4
    arm.add(at(kit.mesh(kit.box(0.1, 2.3, 0.07, 0.02), '#6b4422', 0.012), 0, 1.15, 0))
    arm.add(at(kit.mesh(kit.box(0.6, 1.7, 0.05, 0.02), '#f29a1d', 0.018), 0.32, 1.35, 0.02))
    sails.add(arm)
  }
  mill.add(sails)
  group.add(mill)

  // ── arbres-sucettes ──
  ;[
    [-(hw + 5.5), -(hd + 3.6), 2.6],
    [-(hw + 4.5), 1.5, 2.2],
    [hw + 5.6, -(hd + 4.4), 2.8],
    [hw + 5, 2.2, 2.3],
    [-(hw + 2.2), -(hd + 5.2), 3],
    [hw + 1.6, -(hd + 5.6), 2.4],
  ].forEach(([x, z, h]) => group.add(at(lollipop(kit, h), x, 0, z)))

  // ── barrière jaune au fond, palissade de bois devant ──
  const back = -(hd + 1.4)
  for (let x = -(hw + 6); x <= hw + 6; x += 1.4) group.add(at(kit.mesh(kit.box(0.12, 0.9, 0.12, 0.03), '#e8c42a', 0.015), x, 0.45, back))
  ;[0.45, 0.72].forEach((y) => group.add(at(kit.mesh(kit.box(hw * 2 + 12.2, 0.09, 0.08, 0.03), '#f2d23a', 0.015), 0, y, back)))
  const front = hd + 2.6
  for (let x = -(hw + 6); x <= hw + 6; x += 0.9) {
    const pale = at(new THREE.Group(), x, 0, front + (rand() - 0.5) * 0.1)
    pale.add(at(kit.mesh(kit.box(0.13, 0.7, 0.07, 0.02), '#8a5a2b', 0.014), 0, 0.35, 0))
    pale.add(at(kit.mesh(kit.cone(0.09, 0.16, 4), '#8a5a2b', 0.012), 0, 0.78, 0).rotateY(Math.PI / 4))
    pale.rotation.z = (rand() - 0.5) * 0.12
    group.add(pale)
  }
  ;[0.25, 0.5].forEach((y) => group.add(at(kit.mesh(kit.box(hw * 2 + 12.2, 0.08, 0.06, 0.02), '#7a4c22', 0.014), 0, y, front + 0.06)))

  // ── fleurs-boutons et gros moutons de laine ──
  ;[
    [-(hw + 1.6), hd + 2.1],
    [-1.5, hd + 2.2],
    [hw + 0.6, hd + 2.0],
    [-(hw + 2.4), -0.5],
    [hw + 2.2, 1.0],
  ].forEach(([x, z]) => group.add(at(buttonFlower(kit), x, 0, z, 1.3)))
  const sheep = [
    [-(hw + 2.6), 2.4, 0.5],
    [hw + 2.7, -1.2, -0.6],
  ].map(([x, z, ry], i) => {
    const m = woolly(kit)
    at(m.g, x, 0, z, 1.1)
    m.g.rotation.y = ry
    group.add(m.g)
    return { body: m.body, phase: i * 2.1 }
  })

  sowMeadow(kit, group, rand, Math.max(hw, hd), busy, ['#e2381f', '#ffc21a', '#ffffff', '#ff8a1f'], track)

  return {
    group,
    critters: [],
    update(now: number) {
      sails.rotation.z = -now * 0.7
      sheep.forEach(({ body, phase }) => {
        // ils se dandinent, tout ronds
        body.rotation.z = Math.sin(now * 1.6 + phase) * 0.08
        body.position.y = 0.75 + Math.abs(Math.sin(now * 1.6 + phase)) * 0.06
      })
    },
    dispose() {
      group.removeFromParent()
      own.forEach((x) => x.dispose())
    },
  }
}
