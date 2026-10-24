import * as THREE from 'three'
import { ToonKit, at } from './toon'
import { Farm, seeded, sowMeadow } from './decor'

/**
 * Le décor du troisième niveau, la nuit, ambiance cimetière : arbres sans feuilles, tombes et
 * croix de travers, une crypte, des citrouilles qui luisent, des chauves-souris. Des lampadaires
 * éclairent vraiment le plateau (lumières ponctuelles, qui vacillent un peu).
 */

const STONE = '#8f95ad'
const BARK = '#3a2f4d'

/** un arbre mort : tronc tordu et branches nues, au hasard (mais toujours le même) */
function deadTree(kit: ToonKit, rand: () => number, scale: number) {
  const tree = new THREE.Group()
  tree.scale.setScalar(scale)
  const trunk = at(kit.mesh(kit.cylinder(0.1, 0.2, 1.8, 8), BARK, 0.025), 0, 0.9, 0)
  trunk.rotation.z = (rand() - 0.5) * 0.25
  tree.add(trunk)
  const branch = (parent: THREE.Object3D, y: number, length: number, depth: number) => {
    const pivot = at(new THREE.Group(), 0, y, 0)
    pivot.rotation.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, 0.6 + rand() * 0.6)
    pivot.add(at(kit.mesh(kit.cylinder(0.03 * depth, 0.06 * depth, length, 6), BARK, 0.02), 0, length / 2, 0))
    parent.add(pivot)
    if (depth > 1) for (let i = 0; i < 2; i++) branch(pivot, length * (0.55 + rand() * 0.4), length * 0.6, depth - 1)
  }
  for (let i = 0; i < 4; i++) branch(trunk, 0.2 + rand() * 0.7, 0.7 + rand() * 0.4, 2)
  return tree
}

function tombstone(kit: ToonKit, rand: () => number) {
  const g = new THREE.Group()
  const kind = rand()
  if (kind < 0.45) {
    // stèle arrondie
    g.add(at(kit.mesh(kit.box(0.5, 0.55, 0.14, 0.05), STONE, 0.02), 0, 0.27, 0))
    const top = kit.mesh(kit.cylinder(0.25, 0.25, 0.14, 16), STONE, 0.02)
    top.rotation.x = Math.PI / 2
    g.add(at(top, 0, 0.55, 0))
    g.add(at(kit.mesh(kit.box(0.26, 0.04, 0.02, 0.01), '#5b6078', 0), 0, 0.45, 0.08))
  } else if (kind < 0.8) {
    // croix
    g.add(at(kit.mesh(kit.box(0.12, 0.85, 0.12, 0.03), STONE, 0.02), 0, 0.42, 0))
    g.add(at(kit.mesh(kit.box(0.5, 0.12, 0.12, 0.03), STONE, 0.02), 0, 0.62, 0))
  } else {
    // dalle couchée et petite stèle
    g.add(at(kit.mesh(kit.box(0.55, 0.12, 0.95, 0.04), '#7a809b', 0.02), 0, 0.06, 0.2))
    g.add(at(kit.mesh(kit.box(0.45, 0.4, 0.12, 0.04), STONE, 0.02), 0, 0.2, -0.3))
  }
  g.rotation.set((rand() - 0.5) * 0.25, (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.25)
  return g
}

export function buildGraveyard(kit: ToonKit, hw: number, hd: number): Farm {
  const rand = seeded(91)
  const group = new THREE.Group()
  const own: { dispose: () => void }[] = []
  const track = <T extends { dispose: () => void }>(x: T) => {
    own.push(x)
    return x
  }
  const busy = (x: number, z: number) => Math.abs(x) < hw + 1.3 && Math.abs(z) < hd + 1.3

  // ── arbres morts ──
  ;[
    [-(hw + 2.6), -(hd + 1.8), 1.3],
    [hw + 2.8, -(hd + 2.2), 1.5],
    [-(hw + 4.6), 1.5, 1.2],
    [hw + 4.2, 2.2, 1.35],
    [-2.5, -(hd + 4.2), 1.6],
    [3.4, -(hd + 3.6), 1.25],
    [-(hw + 3.4), hd + 2.4, 1.1],
    [hw + 3, hd + 2.6, 1.2],
  ].forEach(([x, z, s]) => group.add(at(deadTree(kit, rand, s), x, 0, z)))

  // ── tombes et croix ──
  const graves: [number, number][] = []
  for (let i = 0; i < 26; i++) {
    const side = i % 3
    const x = side === 0 ? -(hw + 1.6 + rand() * 3) : side === 1 ? hw + 1.6 + rand() * 3 : (rand() * 2 - 1) * (hw + 2)
    const z = side === 2 ? -(hd + 1.5 + rand() * 2.5) : (rand() * 2 - 1) * (hd + 1.5)
    if (graves.some(([gx, gz]) => (gx - x) ** 2 + (gz - z) ** 2 < 0.8)) continue
    graves.push([x, z])
    group.add(at(tombstone(kit, rand), x, 0, z))
  }

  // ── la crypte, au fond ──
  const crypt = at(new THREE.Group(), -(hw * 0.4), 0, -(hd + 4.2))
  crypt.add(at(kit.mesh(kit.box(2.2, 1.6, 1.6, 0.05), '#6f7591', 0.03), 0, 0.8, 0))
  const roof = new THREE.Shape()
  roof.moveTo(-1.3, 0)
  roof.lineTo(1.3, 0)
  roof.lineTo(0, 0.8)
  roof.closePath()
  const roofGeo = track(new THREE.ExtrudeGeometry(roof, { depth: 1.8, bevelEnabled: false }))
  roofGeo.translate(0, 0, -0.9)
  crypt.add(at(kit.mesh(roofGeo, '#4a4f69', 0), 0, 1.6, 0))
  // l'ouverture sombre, et sa porte sur gonds (côté gauche) : c'est de là que sort le gros mouton
  crypt.add(at(kit.mesh(kit.box(0.7, 1.0, 0.04, 0.02), '#07050d', 0), 0, 0.5, 0.8))
  const lair = at(new THREE.Group(), -0.35, 0, 0.83)
  lair.add(at(kit.mesh(kit.box(0.7, 1.0, 0.05, 0.02), '#4b3a2a', 0.015), 0.35, 0.5, 0))
  ;[0.25, 0.75].forEach((y) => lair.add(at(kit.mesh(kit.box(0.72, 0.06, 0.06, 0.01), '#2a2030', 0), 0.35, y, 0.03)))
  crypt.add(lair)
  ;[-0.85, 0.85].forEach((x) => crypt.add(at(kit.mesh(kit.cylinder(0.12, 0.14, 1.6, 12), '#9aa0b8', 0.02), x, 0.8, 0.85)))
  group.add(crypt)

  // ── citrouilles qui luisent ──
  const glow = track(new THREE.MeshBasicMaterial({ color: '#ffd04a', fog: false }))
  const pumpkins = [
    [-(hw + 1.6), hd + 0.4],
    [hw + 1.7, -(hd + 0.8)],
    [hw + 1.9, hd - 0.4],
  ].map(([x, z]) => {
    const p = at(new THREE.Group(), x, 0, z)
    p.add(at(kit.mesh(kit.sphere(0.32, 16), '#ff7a1a', 0.02), 0, 0.28, 0, [1.15, 0.85, 1.1]))
    p.add(at(kit.mesh(kit.cylinder(0.04, 0.05, 0.14, 6), '#3f6b2a', 0.01), 0, 0.58, 0))
    ;[-0.11, 0.11].forEach((ex) => p.add(at(new THREE.Mesh(kit.cone(0.06, 0.08, 3), glow), ex, 0.34, 0.33)))
    const mouth = at(new THREE.Mesh(kit.box(0.24, 0.06, 0.02, 0.01), glow), 0, 0.2, 0.34)
    p.add(mouth)
    p.rotation.y = (rand() - 0.5) * 0.8
    group.add(p)
    return p
  })

  // ── lampadaires : une vraie lumière chacun ──
  const lamps = [
    [-(hw + 1.1), -(hd + 1.1)],
    [hw + 1.1, -(hd + 1.1)],
    [-(hw + 1.1), hd + 1.1],
    [hw + 1.1, hd + 1.1],
    [-(hw + 1.1), 0],
    [hw + 1.1, 0],
  ].map(([x, z], i) => {
    const lamp = at(new THREE.Group(), x, 0, z)
    lamp.add(at(kit.mesh(kit.cylinder(0.06, 0.09, 2.2, 10), '#1e1b2c', 0.02), 0, 1.1, 0))
    lamp.add(at(kit.mesh(kit.box(0.34, 0.08, 0.34, 0.02), '#1e1b2c', 0.015), 0, 2.2, 0))
    lamp.add(at(kit.mesh(kit.box(0.3, 0.36, 0.3, 0.03), '#1e1b2c', 0.015), 0, 2.45, 0))
    lamp.add(at(new THREE.Mesh(kit.box(0.22, 0.28, 0.22, 0.03), glow), 0, 2.45, 0))
    lamp.add(at(kit.mesh(kit.cone(0.24, 0.2, 4), '#1e1b2c', 0.015), 0, 2.72, 0).rotateY(Math.PI / 4))
    const light = new THREE.PointLight('#ffb35c', 14, 9, 1.4)
    light.position.set(0, 2.35, 0)
    lamp.add(light)
    group.add(lamp)
    return { light, phase: i * 1.7 }
  })

  sowMeadow(kit, group, rand, Math.max(hw, hd), busy, ['#b28cff', '#e8e6ff', '#7f9cff'], track)

  // ── chauves-souris ──
  const batMat = track(new THREE.MeshBasicMaterial({ color: '#120d1c', side: THREE.DoubleSide }))
  const wingGeo = track(new THREE.BufferGeometry())
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.08, 0.42, 0.06, 0, 0, 0, 0.12, 0.42, 0.06, 0, 0.3, -0.05, 0.1, 0, 0, 0.12], 3))
  const bats = Array.from({ length: 6 }, (_, i) => {
    const bat = new THREE.Group()
    bat.add(new THREE.Mesh(kit.sphere(0.08, 8), batMat))
    const wings = [-1, 1].map((s) => {
      const w = new THREE.Mesh(wingGeo, batMat)
      w.scale.x = s
      bat.add(w)
      return w
    })
    group.add(bat)
    return { bat, wings, r: hw + 2 + (i % 3) * 1.6, speed: 0.35 + rand() * 0.3, phase: rand() * 10, h: 3 + rand() * 2 }
  })

  return {
    group,
    lair,
    critters: [],
    update(now: number) {
      lamps.forEach(({ light, phase }) => {
        // les flammes vacillent un peu
        light.intensity = 13 + Math.sin(now * 9 + phase) * 1.2 + Math.sin(now * 23 + phase * 2) * 0.8
      })
      pumpkins.forEach((p, i) => (p.position.y = Math.max(0, Math.sin(now * 3 + i * 2) - 0.85) * 0.6))
      bats.forEach((b) => {
        const a = now * b.speed + b.phase
        b.bat.position.set(Math.cos(a) * b.r, b.h + Math.sin(a * 3) * 0.4, Math.sin(a) * (b.r * 0.7) - hd * 0.3)
        b.bat.rotation.y = -a
        const flap = Math.sin(now * 18 + b.phase) * 0.9
        b.wings[0].rotation.z = flap
        b.wings[1].rotation.z = -flap
      })
    },
    dispose() {
      group.removeFromParent()
      own.forEach((x) => x.dispose())
    },
  }
}
