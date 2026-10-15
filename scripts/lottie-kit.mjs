// Outils communs aux générateurs d'animations Lottie (build-workflow-lottie.mjs,
// build-sound-lottie.mjs) : propriétés animées, formes, groupes, calques, et
// texte dessiné en formes vectorielles à partir des contours extraits par
// extract-glyphs.mjs.

import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FR = 60
export const f = (s) => Math.round(s * FR)

/* ── Propriétés ───────────────────────────────────── */

export const val = (k) => ({ a: 0, k })
export const isProp = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'a' in v
export const asProp = (v) => (isProp(v) ? v : val(v))

const EASE = {
  inOut: { o: { x: 0.65, y: 0 }, i: { x: 0.35, y: 1 } },
  out: { o: { x: 0.2, y: 0.9 }, i: { x: 0.25, y: 1 } },
  linear: { o: { x: 0.5, y: 0.5 }, i: { x: 0.5, y: 0.5 } },
}

/**
 * Propriété animée. points : [[secondes, valeur, easing?]].
 * L'easing d'un point règle le trajet vers le point suivant ; 'hold' fige la valeur jusqu'au suivant.
 * Un 4e élément facultatif {to, ti} courbe le trajet d'une position vers le point suivant ; les deux
 * vont sur le point de DÉPART du trajet : `to` sort du point de départ, `ti` entre dans le point
 * d'arrivée (décalages [dx, dy, 0] vers les poignées de la courbe).
 */
export function anim(points) {
  const pts = []
  for (const p of points) {
    const t = f(p[0])
    if (pts.length && t <= pts[pts.length - 1].t) continue // temps strictement croissants
    pts.push({ t, v: p[1], ease: p[2] ?? 'inOut', extra: p[3] ?? {} })
  }
  if (pts[0].t > 0) pts.unshift({ t: 0, v: pts[0].v, ease: 'linear' })
  return {
    a: 1,
    k: pts.map((p, idx) => {
      const s = Array.isArray(p.v) ? p.v : [p.v]
      if (idx === pts.length - 1) return { t: p.t, s, ...p.extra }
      if (p.ease === 'hold') return { t: p.t, s, h: 1 }
      return { t: p.t, s, ...EASE[p.ease], ...p.extra }
    }),
  }
}

/* ── Formes ───────────────────────────────────────── */

export const rc = (w, h, r, p = [0, 0]) => ({ ty: 'rc', d: 1, s: val([w, h]), p: val(p), r: val(r), nm: 'rect' })
export const el = (w, h, p = [0, 0]) => ({ ty: 'el', d: 1, s: val([w, h]), p: val(p), nm: 'ellipse' })
export const sh = (v, i, o, c) => ({ ty: 'sh', ks: val({ i, o, v, c }), nm: 'path' })
export const poly = (pts, closed = false) =>
  sh(pts, pts.map(() => [0, 0]), pts.map(() => [0, 0]), closed)
export const fl = (color, opacity = 100) => ({ ty: 'fl', c: asProp(color), o: asProp(opacity), r: 1, nm: 'fill' })
export const st = (color, width, opacity = 100) => ({
  ty: 'st', c: asProp(color), o: asProp(opacity), w: asProp(width), lc: 2, lj: 2, ml: 4, nm: 'stroke',
})
export const tm = (end, start = 0) => ({ ty: 'tm', s: asProp(start), e: asProp(end), o: val(0), m: 1, nm: 'trim' })
export const tr = ({ p = [0, 0], a = [0, 0], s = [100, 100], o = 100, r = 0 } = {}) => ({
  ty: 'tr', p: asProp(p), a: val(a), s: asProp(s), r: asProp(r), o: asProp(o), sk: val(0), sa: val(0), nm: 'transform',
})
// Dans un groupe, le style listé en premier est dessiné au-dessus des suivants.
export const group = (nm, items, transform) => ({ ty: 'gr', nm, it: [...items, tr(transform)] })

/* ── Calques ──────────────────────────────────────── */

let IND = 0
export const resetLayerIndex = () => {
  IND = 0
}

/** Calque de formes. `op` (en images) est la durée totale de la boucle. */
export const layer = (nm, shapes, { p = [0, 0], s = [100, 100], o = 100, op } = {}) => ({
  ddd: 0,
  ind: ++IND,
  ty: 4,
  nm,
  sr: 1,
  ks: {
    o: asProp(o),
    r: val(0),
    p: isProp(p) ? p : val([p[0], p[1], 0]),
    a: val([0, 0, 0]),
    s: isProp(s) ? s : val([s[0], s[1], 100]),
  },
  ao: 0,
  shapes,
  ip: 0,
  op,
  st: 0,
  bm: 0,
})

/* ── Vecteurs ─────────────────────────────────────── */

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
export const mul = (a, k) => [a[0] * k, a[1] * k]

/* ── Texte en formes vectorielles ─────────────────── */

const FONT_FILE = resolve(dirname(fileURLToPath(import.meta.url)), 'fonts/bricolage-grotesque.glyphs.json')
let FONTS
/** Contours d'une graisse (500, 700) de Bricolage Grotesque. */
export function font(weight) {
  FONTS ??= JSON.parse(readFileSync(FONT_FILE, 'utf8'))
  if (!FONTS[weight]) throw new Error(`graisse absente : ${weight}`)
  return FONTS[weight]
}

/** Largeur d'un texte, en px, pour une taille donnée. */
export function textWidth(fnt, str, size) {
  let w = 0
  for (const ch of str) {
    const g = fnt.glyphs[ch]
    if (!g) throw new Error(`lettre absente de la police : ${JSON.stringify(ch)} (voir extract-glyphs.mjs)`)
    w += g.adv * size
  }
  return w
}

/** Contours (un tracé fermé par contour) d'une lettre posée à (ox, oy) sur sa ligne de base. */
function glyphContours(cmds, ox, oy, size) {
  const out = []
  const r2 = (n) => Math.round(n * 100) / 100
  const P = (x, y) => [r2(ox + x * size), r2(oy + y * size)]
  let v = []
  let i = []
  let o = []
  const close = () => {
    if (!v.length) return
    const first = v[0]
    const last = v[v.length - 1]
    // si le dernier point retombe sur le premier, on les fusionne
    if (v.length > 1 && Math.abs(first[0] - last[0]) < 1e-6 && Math.abs(first[1] - last[1]) < 1e-6) {
      i[0] = i[v.length - 1]
      v.pop()
      i.pop()
      o.pop()
    }
    out.push(sh(v, i, o, true))
    v = []
    i = []
    o = []
  }
  for (const c of cmds) {
    if (c[0] === 'M') {
      close()
      v = [P(c[1], c[2])]
      i = [[0, 0]]
      o = [[0, 0]]
    } else if (c[0] === 'L') {
      v.push(P(c[1], c[2]))
      i.push([0, 0])
      o.push([0, 0])
    } else if (c[0] === 'C') {
      const c1 = P(c[1], c[2])
      const c2 = P(c[3], c[4])
      const p = P(c[5], c[6])
      const prev = v[v.length - 1]
      o[o.length - 1] = [c1[0] - prev[0], c1[1] - prev[1]]
      v.push(p)
      i.push([c2[0] - p[0], c2[1] - p[1]])
      o.push([0, 0])
    } else if (c[0] === 'Z') {
      close()
    }
  }
  close()
  return out
}

/**
 * Un texte, dessiné en formes : un groupe avec un seul remplissage.
 * x, y : point d'ancrage sur la ligne de base ; anchor : 'start' | 'middle' | 'end'.
 * `transform` (opacité, position, échelle animées...) s'applique au groupe entier.
 */
export function textGroup(fnt, str, { size, x, y, anchor = 'start', color, opacity = 100, name, transform }) {
  const width = textWidth(fnt, str, size)
  let pen = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x
  const shapes = []
  for (const ch of str) {
    const g = fnt.glyphs[ch]
    shapes.push(...glyphContours(g.d, pen, y, size))
    pen += g.adv * size
  }
  return group(name ?? `texte-${str.slice(0, 12)}`, [...shapes, fl(color, opacity)], transform)
}

/* ── Écriture ─────────────────────────────────────── */

export function writeJson(file, doc, label = '') {
  writeFileSync(file, JSON.stringify(doc, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)))
  const kb = (statSync(file).size / 1024).toFixed(1)
  console.log(`${file.split(/[\\/]/).pop()}  ${kb} Ko  ${label}`)
}

/** Ajoute des entrées au manifest (dimensions des animations, lues par les composants). */
export function updateManifest(dir, patch) {
  const file = resolve(dir, 'manifest.json')
  let current = {}
  try {
    current = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    // pas encore de manifest
  }
  writeFileSync(file, JSON.stringify({ ...current, ...patch }, null, 2) + '\n')
}
