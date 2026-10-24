import * as THREE from 'three'
import { ToonKit, at } from './toon'
import { Critter, Farm, seeded, sowMeadow } from './decor'

/**
 * Le décor du deuxième niveau, au crépuscule : un pré avec des vaches (qui font les clowns,
 * et meuglent quand on clique dessus), un tracteur qui fume au ralenti, des bottes de foin,
 * des arbres et des lucioles. Pas de grange ici.
 * Le sud du pré reste dégagé : c'est par là qu'arrive le chemin du niveau précédent.
 */

const INK = '#1e1426'

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3)

/** une vache cartoon, tournée vers +z ; renvoie ses parties animées */
function buildCow(kit: ToonKit) {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const white = '#ffffff'
  body.add(at(kit.mesh(kit.box(0.6, 0.55, 1.0, 0.2), white, 0.024), 0, 0.62, 0))
  // taches noires
  ;[
    [0.29, 0.7, 0.15, 0.16],
    [-0.29, 0.6, -0.2, 0.19],
    [0.2, 0.88, -0.25, 0.14],
    [-0.12, 0.9, 0.25, 0.11],
    [0.29, 0.55, -0.3, 0.1],
  ].forEach(([x, y, z, r]) => {
    const spot = kit.mesh(kit.sphere(r, 12), INK, 0)
    spot.scale.set(x === 0 ? 1 : Math.abs(x) > 0.25 ? 0.25 : 1, Math.abs(x) > 0.25 ? 1 : 0.3, 1.2)
    body.add(at(spot, x, y, z))
  })
  // pis rose, queue
  body.add(at(kit.mesh(kit.sphere(0.11, 12), '#ff9ec4', 0.012), 0, 0.33, -0.25, [1.1, 0.7, 1]))
  const tail = at(new THREE.Group(), 0, 0.82, -0.5)
  tail.add(at(kit.mesh(kit.cylinder(0.025, 0.02, 0.45, 6), white, 0.01), 0, -0.2, -0.05))
  tail.add(at(kit.mesh(kit.sphere(0.06, 8), INK, 0.01), 0, -0.44, -0.08, [1, 1.4, 1]))
  tail.rotation.x = 0.35
  body.add(tail)

  const head = at(new THREE.Group(), 0, 0.82, 0.55)
  body.add(head)
  head.add(kit.mesh(kit.box(0.4, 0.38, 0.4, 0.13), white, 0.022))
  head.add(at(kit.mesh(kit.sphere(0.12, 12), INK, 0), 0.1, 0.12, 0.05, [0.9, 0.6, 1.2]))
  const snout = at(kit.mesh(kit.box(0.38, 0.2, 0.18, 0.08), '#ff9ec4', 0.016), 0, -0.1, 0.22)
  head.add(snout)
  ;[-1, 1].forEach((s) => snout.add(at(kit.mesh(kit.sphere(0.025, 8), '#b0336a', 0), s * 0.08, 0.02, 0.09)))
  const eyes = [-1, 1].map((s) => {
    const e = at(new THREE.Group(), s * 0.11, 0.07, 0.19)
    e.add(kit.mesh(kit.sphere(0.055, 12), '#ffffff', 0.008))
    e.add(at(kit.mesh(kit.sphere(0.03, 10), '#120818', 0), 0, 0, 0.035))
    head.add(e)
    return e
  })
  ;[-1, 1].forEach((s) => {
    const horn = at(kit.mesh(kit.cone(0.04, 0.16, 8), '#fff1c9', 0.01), s * 0.14, 0.24, -0.05)
    horn.rotation.z = -s * 0.5
    head.add(horn)
  })
  const ears = [-1, 1].map((s) => {
    const ear = at(new THREE.Group(), s * 0.22, 0.08, -0.04)
    ear.add(at(kit.mesh(kit.sphere(0.08, 10), '#ffb3cf', 0.012), s * 0.06, 0, 0, [1.4, 0.55, 0.9]))
    head.add(ear)
    return ear
  })
  // la cloche
  head.add(at(kit.mesh(kit.sphere(0.07, 10), '#ffcc00', 0.012), 0, -0.26, 0.05))

  const legs = [
    [-0.18, 0.32],
    [0.18, 0.32],
    [-0.18, -0.32],
    [0.18, -0.32],
  ].map(([x, z]) => {
    const leg = at(new THREE.Group(), x, 0.38, z)
    leg.add(at(kit.mesh(kit.cylinder(0.075, 0.07, 0.36, 10), white, 0.014), 0, -0.18, 0))
    leg.add(at(kit.mesh(kit.cylinder(0.08, 0.08, 0.08, 10), INK, 0.01), 0, -0.34, 0))
    root.add(leg)
    return leg
  })
  return { root, body, head, snout, tail, eyes, ears, legs }
}

/** le tracteur rouge, au ralenti */
function buildTractor(kit: ToonKit) {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const red = '#ff3b30'
  body.add(at(kit.mesh(kit.box(0.8, 0.45, 1.5, 0.1), red, 0.025), 0, 0.75, 0.1))
  body.add(at(kit.mesh(kit.box(0.6, 0.35, 0.7, 0.08), red, 0.022), 0, 0.92, 0.75))
  body.add(at(kit.mesh(kit.box(0.5, 0.08, 0.05, 0.02), '#ffd23f', 0.01), 0, 0.85, 1.11))
  // cabine : montants, toit, vitres
  ;[
    [-0.36, -0.55],
    [0.36, -0.55],
    [-0.36, 0.05],
    [0.36, 0.05],
  ].forEach(([x, z]) => body.add(at(kit.mesh(kit.box(0.07, 0.7, 0.07, 0.02), '#2a2a33', 0.01), x, 1.3, z)))
  body.add(at(kit.mesh(kit.box(0.9, 0.08, 0.8, 0.03), red, 0.02), 0, 1.68, -0.25))
  const glass = new THREE.MeshToonMaterial({ color: '#8fe0ff', gradientMap: kit.gradient, transparent: true, opacity: 0.55 })
  body.add(at(new THREE.Mesh(kit.box(0.7, 0.55, 0.02, 0.01), glass), 0, 1.3, 0.05))
  // roues : grandes derrière, petites devant
  const wheels: THREE.Object3D[] = []
  ;[
    [-0.52, 0.5, -0.4, 0.5, 0.3],
    [0.52, 0.5, -0.4, 0.5, 0.3],
    [-0.45, 0.3, 0.75, 0.3, 0.22],
    [0.45, 0.3, 0.75, 0.3, 0.22],
  ].forEach(([x, y, z, r, w]) => {
    const wheel = at(new THREE.Group(), x, y, z)
    const tyre = kit.mesh(kit.cylinder(r, r, w, 22), '#2a2a33', 0.022)
    tyre.rotation.z = Math.PI / 2
    const hub = kit.mesh(kit.cylinder(r * 0.5, r * 0.5, w + 0.02, 16), '#ffd23f', 0.012)
    hub.rotation.z = Math.PI / 2
    wheel.add(tyre, hub)
    root.add(wheel)
    wheels.push(wheel)
  })
  // pot d'échappement
  body.add(at(kit.mesh(kit.cylinder(0.05, 0.05, 0.6, 8), '#4a4a55', 0.01), 0.22, 1.35, 0.85))
  return { root, body, wheels, exhaust: new THREE.Vector3(0.22, 1.7, 0.85), glass }
}

export function buildPasture(kit: ToonKit, hw: number, hd: number, entryX: number): Farm {
  const rand = seeded(23)
  const group = new THREE.Group()
  const own: { dispose: () => void }[] = []
  const track = <T extends { dispose: () => void }>(x: T) => {
    own.push(x)
    return x
  }
  const busy = (x: number, z: number) =>
    (Math.abs(x) < hw + 1.3 && Math.abs(z) < hd + 1.3) ||
    // le sud reste au niveau précédent, et au chemin qui en arrive
    z > hd + 1.2 ||
    (Math.abs(x - entryX) < 1.8 && z > hd)

  // ── vaches ──
  const cows = [
    [-(hw + 2.3), -0.8, 0.9],
    [-(hw + 3.2), 2.4, 1.4],
    [hw + 2.4, 0.6, -1.0],
    [hw + 1.8, -(hd + 2.2), -0.4],
    [-1.2, -(hd + 2.4), 0.3],
  ].map(([x, z, ry], i) => {
    const cow = buildCow(kit)
    at(cow.root, x, 0, z, 0.95)
    cow.root.rotation.y = ry
    group.add(cow.root)
    return {
      ...cow,
      phase: rand() * 10,
      voice: 0.8 + rand() * 0.45,
      trickAt: 3 + rand() * 6,
      trick: 0,
      trickT0: -10,
      pokeT0: -10,
      blinkAt: rand() * 4,
    }
  })

  const critters: Critter[] = cows.map((c) => ({
    root: c.root,
    voice: c.voice,
    poke: (now: number) => {
      c.pokeT0 = now
    },
  }))

  // ── tracteur ──
  const tractor = buildTractor(kit)
  track(tractor.glass)
  at(tractor.root, hw + 3.1, 0, -(hd + 0.6))
  tractor.root.rotation.y = -0.75
  group.add(tractor.root)
  const smoke = Array.from({ length: 5 }, (_, i) => {
    const puff = kit.mesh(kit.sphere(0.12, 10), '#c9c1d6', 0.012)
    puff.castShadow = false
    tractor.body.add(puff)
    return { puff, offset: i / 5 }
  })

  // ── foin : rouleaux et une pile de bottes carrées ──
  const roll = (x: number, z: number, ry: number, standing = false) => {
    const b = at(new THREE.Group(), x, 0, z)
    b.rotation.y = ry
    const r = kit.mesh(kit.cylinder(0.5, 0.5, 0.9, 22), '#ffc93a', 0.025)
    if (standing) r.position.y = 0.45
    else {
      r.rotation.z = Math.PI / 2
      r.position.y = 0.5
    }
    b.add(r)
    group.add(b)
  }
  roll(-(hw + 2.0), -(hd + 1.4), 0.4)
  roll(-(hw + 3.1), -(hd + 1.0), -0.3, true)
  roll(hw + 2.2, 2.6, 1.1)
  const stack = at(new THREE.Group(), -(hw + 2.6), 0, 1.4)
  stack.rotation.y = 0.5
  ;[
    [-0.38, 0.22, 0],
    [0.38, 0.22, 0],
    [0, 0.62, 0],
  ].forEach(([x, y, z]) => stack.add(at(kit.mesh(kit.box(0.72, 0.4, 0.5, 0.05), '#ffd75e', 0.02), x, y, z)))
  group.add(stack)

  // ── arbres (plus sombres, la nuit tombe) ──
  const tree = (x: number, z: number, s: number, pine: boolean) => {
    const t = at(new THREE.Group(), x, 0, z, s)
    t.add(at(kit.mesh(kit.cylinder(0.12, 0.17, 0.9, 10), '#7a3d18', 0.025), 0, 0.45, 0))
    if (pine) {
      ;[
        [0.95, 1.1, 1.1],
        [0.75, 0.95, 1.7],
        [0.5, 0.8, 2.25],
      ].forEach(([r, h, y]) => t.add(at(kit.mesh(kit.cone(r, h, 16), '#0f8a3a', 0.03), 0, y, 0)))
    } else {
      ;[
        [0, 1.45, 0, 0.72, '#1aa548'],
        [-0.38, 1.2, 0.1, 0.5, '#2bbf55'],
        [0.4, 1.25, -0.05, 0.52, '#22b04d'],
      ].forEach(([cx, cy, cz, r, c]) => t.add(at(kit.mesh(kit.sphere(r as number, 18), c as string, 0.03), cx as number, cy as number, cz as number)))
    }
    group.add(t)
  }
  tree(-(hw + 5.2), -(hd + 3.2), 1.3, true)
  tree(-(hw + 1.2), -(hd + 4.6), 1.15, false)
  tree(2.8, -(hd + 5.4), 1.35, true)
  tree(hw + 5.5, -(hd + 2.6), 1.2, false)
  tree(-(hw + 6.4), 1.2, 1.25, false)
  tree(hw + 6.2, 2.4, 1.3, true)
  tree(hw + 4.6, -(hd + 5.8), 1.1, true)

  sowMeadow(kit, group, rand, Math.max(hw, hd), busy, ['#ff7fb0', '#ffe066', '#c79bff', '#ffffff'], track)

  // ── lucioles ──
  const glowMat = track(new THREE.MeshBasicMaterial({ color: '#fff59a', transparent: true, opacity: 0.95, fog: false }))
  const flies = Array.from({ length: 36 }, () => {
    let x = 0
    let z = 0
    do {
      x = (rand() * 2 - 1) * (hw + 5)
      z = -(hd + 5) + rand() * (2 * hd + 6)
    } while (Math.abs(x) < hw + 0.8 && Math.abs(z) < hd + 0.8)
    const fly = at(new THREE.Mesh(kit.sphere(0.045, 8), glowMat), x, 0.4 + rand() * 1.4, z)
    group.add(fly)
    return { fly, x, y: fly.position.y, z, phase: rand() * 10 }
  })

  return {
    group,
    critters,
    update(now: number) {
      cows.forEach((c) => {
        // au repos : rumine (mufle de côté), queue qui fouette, oreilles qui battent
        c.snout.position.x = Math.sin(now * 5 + c.phase) * 0.025
        c.tail.rotation.z = Math.sin(now * 2.6 + c.phase) * 0.5
        c.ears.forEach((e, i) => {
          e.rotation.z = (i ? -1 : 1) * (0.2 + Math.max(0, Math.sin(now * 1.9 + c.phase) - 0.85) * 4)
        })
        c.head.rotation.x = Math.sin(now * 1.3 + c.phase) * 0.08
        let y = 0
        let spin = 0
        let roll = 0
        let squash = 0
        // de temps en temps, un numéro : pirouette, ou petite danse
        if (now > c.trickAt && now - c.pokeT0 > 1.5) {
          c.trickT0 = now
          c.trick = rand() < 0.5 ? 0 : 1
          c.trickAt = now + 6 + rand() * 8
        }
        const tp = (now - c.trickT0) / 1.1
        if (tp >= 0 && tp < 1) {
          if (c.trick === 0) {
            y += Math.sin(Math.PI * tp) * 0.55
            spin = easeOut(tp) * Math.PI * 2
          } else {
            roll = Math.sin(tp * Math.PI * 6) * 0.22
            y += Math.abs(Math.sin(tp * Math.PI * 6)) * 0.12
          }
        }
        // cliquée : écrasée de surprise, puis bond en l'air, yeux exorbités, tête qui secoue
        const pp = (now - c.pokeT0) / 1.2
        let wide = 1
        if (pp >= 0 && pp < 1) {
          if (pp < 0.15) squash = Math.sin((pp / 0.15) * Math.PI) * 0.25
          else y += Math.sin(((pp - 0.15) / 0.85) * Math.PI) * 0.9
          spin += pp > 0.15 ? Math.sin((pp - 0.15) * Math.PI * 4) * 0.3 : 0
          c.head.rotation.y = Math.sin(pp * 40) * 0.35 * (1 - pp)
          wide = 1.6
        } else {
          c.head.rotation.y = Math.sin(now * 0.7 + c.phase) * 0.3
        }
        c.body.position.y = y + Math.sin(now * 2 + c.phase) * 0.01
        c.body.rotation.y = spin
        c.body.rotation.z = roll
        c.body.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5)
        c.legs.forEach((l) => (l.position.y = 0.38 + y))
        const blink = (now + c.phase) % 4.2 < 0.12
        c.eyes.forEach((e) => e.scale.set(wide, blink ? 0.15 : wide, wide))
      })
      // le tracteur tremble au ralenti et crache de la fumée
      tractor.body.position.y = Math.abs(Math.sin(now * 38)) * 0.015
      smoke.forEach(({ puff, offset }) => {
        const t = (now * 0.5 + offset) % 1
        puff.position.set(tractor.exhaust.x + Math.sin(t * 6 + offset * 9) * 0.1, tractor.exhaust.y + t * 1.3, tractor.exhaust.z - t * 0.3)
        puff.scale.setScalar(0.4 + t * 1.6)
        puff.visible = t < 0.92
      })
      // les lucioles flottent et clignotent
      flies.forEach((f) => {
        f.fly.position.set(f.x + Math.sin(now * 0.6 + f.phase) * 0.5, f.y + Math.sin(now * 0.9 + f.phase * 2) * 0.25, f.z + Math.cos(now * 0.5 + f.phase) * 0.5)
        const on = 0.5 + 0.5 * Math.sin(now * 2.2 + f.phase * 3)
        f.fly.scale.setScalar(0.4 + on * 0.9)
      })
    },
    dispose() {
      group.removeFromParent()
      own.forEach((x) => x.dispose())
    },
  }
}
