// Génère les animations Lottie des diagrammes du site :
//   workflow  Notion → développement → validation → production   (À propos)
//   ssf       Code → SAST → Build → Scan → Registry → Deploy     (Secure Software Factory)
//   appsec    Secrets → SAST → SCA → Tests → Image → DAST        (AppSec Lab)
//
//   node scripts/build-workflow-lottie.mjs
//
// Écrit dans src/assets/lottie/ : <nom>-h.json (horizontal, grands écrans),
// <nom>-v.json (vertical, téléphone) et manifest.json (dimensions, lues par le
// composant WorkflowLottie). Le texte n'est pas dans les animations : les
// libellés sont du HTML (même typographie que le site).
// Une bille « tâche » passe d'une étape à l'autre ; chaque étape s'allume à son
// tour, puis tout retombe doucement et la boucle recommence.

import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/lottie')

/* ── Chaînes ──────────────────────────────────────── */

// interval : délai entre deux étapes ; travel : trajet de la bille ; badge : taille d'une étape
// rowV : hauteur d'une étape dans la version verticale
const CHAINS = {
  workflow: { icons: ['tasks', 'code', 'review', 'rocket'], interval: 1.9, travel: 0.95, badge: 76, rowV: 150 },
  ssf: { icons: ['code', 'magnifier', 'cube', 'shield', 'layers', 'servers'], interval: 1.3, travel: 0.7, badge: 68, rowV: 130 },
  appsec: { icons: ['key', 'magnifier', 'cube', 'flask', 'shield', 'bug'], interval: 1.3, travel: 0.7, badge: 68, rowV: 130 },
}

/* ── Réglages communs ─────────────────────────────── */

const FR = 60
const W_H = 960 // largeur de la version horizontale
const H_H = 150 // hauteur de la version horizontale
const W_V = 144 // largeur de la version verticale
const GAP = 12 // espace entre un badge et son connecteur
const STROKE = 2.4 // épaisseur des icônes

const ACCENT = [1, 0.4196, 0.1725, 1] // #ff6b2c, l'accent du site
const INK = [0.93, 0.93, 0.93, 1] // #ededed, le texte du site

// Opacité d'une étape : à venir / en cours / déjà passée (comme l'ancien diagramme)
const FUTURE = 38
const CURRENT = 100
const PAST = 72

// Calés sur la chaîne en cours de génération (voir setup)
let ACTIVATE = []
let TRAVEL_S = 0
let BADGE = 76
let RESET_FROM = 0
let RESET_TO = 0
let LOOP_S = 0
let POSTER_S = 0

function setup(chain) {
  ACTIVATE = chain.icons.map((_, i) => 0.4 + i * chain.interval)
  TRAVEL_S = chain.travel
  BADGE = chain.badge
  const last = ACTIVATE[ACTIVATE.length - 1]
  RESET_FROM = last + 1.8 // retour au calme
  RESET_TO = RESET_FROM + 0.7
  LOOP_S = RESET_TO + 0.2 // durée d'une boucle
  POSTER_S = last + 1.4 // image figée (visiteurs qui limitent les animations)
}

/* ── Outils Lottie ────────────────────────────────── */

const f = (s) => Math.round(s * FR)
const val = (k) => ({ a: 0, k })
const isProp = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'a' in v
const asProp = (v) => (isProp(v) ? v : val(v))

const EASE = {
  inOut: { o: { x: 0.65, y: 0 }, i: { x: 0.35, y: 1 } },
  out: { o: { x: 0.2, y: 0.9 }, i: { x: 0.25, y: 1 } },
  linear: { o: { x: 0.5, y: 0.5 }, i: { x: 0.5, y: 0.5 } },
}

/**
 * Propriété animée. points : [[secondes, valeur, easing?]].
 * L'easing d'un point règle le trajet vers le point suivant ; 'hold' fige la valeur jusqu'au suivant.
 */
function anim(points) {
  const pts = []
  for (const p of points) {
    const t = f(p[0])
    if (pts.length && t <= pts[pts.length - 1].t) continue // temps strictement croissants
    pts.push({ t, v: p[1], ease: p[2] ?? 'inOut' })
  }
  if (pts[0].t > 0) pts.unshift({ t: 0, v: pts[0].v, ease: 'linear' })
  return {
    a: 1,
    k: pts.map((p, idx) => {
      const s = Array.isArray(p.v) ? p.v : [p.v]
      if (idx === pts.length - 1) return { t: p.t, s }
      if (p.ease === 'hold') return { t: p.t, s, h: 1 }
      return { t: p.t, s, ...EASE[p.ease] }
    }),
  }
}

/** Couleur : repos → accent à l'allumage → repos au retour au calme. */
const colorAt = (act, delay = 0) =>
  anim([
    [0, INK, 'linear'],
    [act + delay, INK, 'out'],
    [act + delay + 0.35, ACCENT, 'linear'],
    [RESET_FROM, ACCENT],
    [RESET_TO, INK],
  ])

/** Valeur qui monte de `from` à `to` à l'allumage, puis revient au calme. */
const showAt = (act, delay, dur, from, to) =>
  anim([
    [0, from, 'linear'],
    [act + delay, from, 'out'],
    [act + delay + dur, to, 'linear'],
    [RESET_FROM, to],
    [RESET_TO, from],
  ])

const rc = (w, h, r, p = [0, 0]) => ({ ty: 'rc', d: 1, s: val([w, h]), p: val(p), r: val(r), nm: 'rect' })
const el = (w, h, p = [0, 0]) => ({ ty: 'el', d: 1, s: val([w, h]), p: val(p), nm: 'ellipse' })
const sh = (v, i, o, c) => ({ ty: 'sh', ks: val({ i, o, v, c }), nm: 'path' })
const poly = (pts, closed = false) =>
  sh(pts, pts.map(() => [0, 0]), pts.map(() => [0, 0]), closed)
const fl = (color, opacity = 100) => ({ ty: 'fl', c: asProp(color), o: asProp(opacity), r: 1, nm: 'fill' })
const st = (color, width, opacity = 100) => ({
  ty: 'st', c: asProp(color), o: asProp(opacity), w: val(width), lc: 2, lj: 2, ml: 4, nm: 'stroke',
})
const tm = (end) => ({ ty: 'tm', s: val(0), e: asProp(end), o: val(0), m: 1, nm: 'trim' })
const tr = ({ p = [0, 0], a = [0, 0], s = [100, 100], o = 100, r = 0 } = {}) => ({
  ty: 'tr', p: asProp(p), a: val(a), s: asProp(s), r: asProp(r), o: asProp(o), sk: val(0), sa: val(0), nm: 'transform',
})
// Dans un groupe, le style listé en premier est dessiné au-dessus des suivants.
const group = (nm, items, transform) => ({ ty: 'gr', nm, it: [...items, tr(transform)] })

let IND = 0
const layer = (nm, shapes, { p = [0, 0], s = [100, 100], o = 100 } = {}) => ({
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
  op: f(LOOP_S),
  st: 0,
  bm: 0,
})

const add = (a, b) => [a[0] + b[0], a[1] + b[1]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
const mul = (a, k) => [a[0] * k, a[1] * k]

/* ── Icônes (coordonnées locales, centrées sur 0,0) ── */

/** « Je consulte mes tâches » : une page dont les trois tâches s'éclairent l'une après l'autre. */
function iconTasks(act) {
  const items = [group('page', [rc(34, 42, 8), st(colorAt(act), STROKE)])]
  ;[-10, 0, 10].forEach((y, n) => {
    const d = 0.12 + n * 0.15
    items.push(
      group(`task-dot-${n}`, [el(4.4, 4.4, [-9.5, y]), fl(colorAt(act, d))]),
      group(`task-line-${n}`, [poly([[-3.5, y], [9, y]]), st(colorAt(act, d), STROKE)]),
    )
  })
  return items
}

/** Code : </> et un curseur qui clignote trois fois. */
function iconCode(act) {
  const base = act + 0.45
  const blink = [[0, 0, 'hold']]
  for (let n = 0; n < 3; n++) blink.push([base + n * 0.6, 100, 'hold'], [base + n * 0.6 + 0.3, 0, 'hold'])
  blink.push([base + 1.8, 100, 'inOut'], [RESET_FROM, 100], [RESET_TO, 0])
  return [
    group(
      'chevrons',
      [
        poly([[-5, -9], [-14, 0], [-5, 9]]),
        poly([[5, -9], [14, 0], [5, 9]]),
        poly([[2.5, -12], [-2.5, 12]]),
        st(colorAt(act), STROKE),
      ],
      { p: [-3, 0] },
    ),
    group('cursor', [poly([[18, -7], [18, 7]]), st(colorAt(act), STROKE, anim(blink))]),
  ]
}

/** Coche qui se trace (validation, scan). */
const checkTrim = (act) =>
  anim([[0, 0, 'linear'], [act + 0.15, 0, 'out'], [act + 0.6, 100, 'linear'], [RESET_FROM, 100], [RESET_TO, 0]])

/** « Revue par les collègues » : un cercle, puis la coche qui se trace. */
function iconReview(act) {
  return [
    group('ring', [el(32, 32), st(colorAt(act), STROKE)]),
    group('check', [poly([[-7.5, 1], [-2, 6.5], [8, -5.5]]), tm(checkTrim(act)), st(colorAt(act, 0.1), STROKE)]),
  ]
}

/** « Déploiement via CI/CD » : une fusée qui décolle un peu, flamme comprise. */
function iconRocket(act) {
  const lift = anim([
    [0, [0, 0], 'linear'],
    [act, [0, 0], 'out'],
    [act + 0.7, [0, -5], 'linear'],
    [RESET_FROM, [0, -5]],
    [RESET_TO, [0, 0]],
  ])
  // la flamme vacille un moment, puis se stabilise
  const flicker = [[0, [100, 60], 'linear'], [act, [100, 60], 'out']]
  ;[[100, 118], [100, 84], [100, 112], [100, 90], [100, 108], [100, 100]].forEach((v, n) =>
    flicker.push([act + 0.25 + n * 0.22, v, 'inOut']),
  )
  flicker.push([RESET_FROM, [100, 100]], [RESET_TO, [100, 60]])

  const body = sh(
    [[0, -20], [8.5, -4], [8.5, 9], [-8.5, 9], [-8.5, -4]],
    [[-4.5, 3], [0, -6], [0, 0], [0, 0], [0, 0]],
    [[4.5, 3], [0, 0], [0, 0], [0, 0], [0, -6]],
    true,
  )
  const flame = sh([[4.5, 10], [0, 22], [-4.5, 10]], [[0, 0], [2, -4], [0, 5]], [[0, 5], [-2, -4], [0, 0]], true)
  return [
    group(
      'rocket-lift',
      [
        group('flame', [flame, fl(ACCENT, showAt(act, 0, 0.3, 0, 100))], { a: [0, 10], p: [0, 10], s: anim(flicker) }),
        group('hull', [
          body,
          poly([[-8.5, 1], [-14.5, 11], [-8.5, 8]], true),
          poly([[8.5, 1], [14.5, 11], [8.5, 8]], true),
          st(colorAt(act), STROKE),
        ]),
        group('window', [el(6, 6, [0, -5]), st(colorAt(act, 0.1), 2)]),
      ],
      { p: lift },
    ),
  ]
}

/** SAST : une loupe qui balaie le code. */
function iconMagnifier(act) {
  const sweep = anim([
    [0, [0, 0], 'linear'],
    [act, [0, 0], 'out'],
    [act + 0.3, [4, 0]],
    [act + 0.75, [-4, 0]],
    [act + 1.1, [0, 0]],
  ])
  return [group('loupe', [el(20, 20, [-3, -3]), poly([[4.5, 4.5], [14, 14]]), st(colorAt(act), STROKE)], { p: sweep })]
}

/** Build : un cube dont les arêtes intérieures se tracent (il se « construit »). */
function iconCube(act) {
  return [
    group('cube', [poly([[0, -17], [14.7, -8.5], [14.7, 8.5], [0, 17], [-14.7, 8.5], [-14.7, -8.5]], true), st(colorAt(act), STROKE)]),
    group('aretes', [
      poly([[-14.7, -8.5], [0, 0], [14.7, -8.5]]),
      poly([[0, 0], [0, 17]]),
      tm(showAt(act, 0.1, 0.5, 0, 100)),
      st(colorAt(act, 0.1), STROKE),
    ]),
  ]
}

/** Scan : un bouclier, puis la coche qui se trace. */
function iconShield(act) {
  const shield = sh(
    [[0, -18], [15, -12], [0, 18], [-15, -12]],
    [[0, 0], [0, 0], [7, -5], [0, 14]],
    [[0, 0], [0, 14], [-7, -5], [0, 0]],
    true,
  )
  return [
    group('bouclier', [shield, st(colorAt(act), STROKE)]),
    group('coche', [poly([[-6, -1], [-1.5, 4], [7, -6]]), tm(checkTrim(act)), st(colorAt(act, 0.1), STROKE)]),
  ]
}

/** Registry : des couches empilées ; celle du dessus se pose. */
function iconLayers(act) {
  const drop = anim([[0, [0, -6], 'linear'], [act, [0, -6], 'out'], [act + 0.55, [0, 0], 'linear'], [RESET_FROM, [0, 0]], [RESET_TO, [0, -6]]])
  return [
    group('couches', [poly([[-15, 3], [0, 11], [15, 3]]), poly([[-15, 10], [0, 18], [15, 10]]), st(colorAt(act), STROKE)], { p: [0, -2] }),
    group('couche-haute', [poly([[0, -15], [15, -7], [0, 1], [-15, -7]], true), st(colorAt(act), STROKE)], { p: drop }),
  ]
}

/** Deploy : un cluster de serveurs dont les voyants s'allument un à un. */
function iconServers(act) {
  const items = []
  ;[-11, 0, 11].forEach((y, n) => {
    const d = 0.1 + n * 0.18
    items.push(
      group(`serveur-${n}`, [rc(32, 9, 3, [0, y]), st(colorAt(act, d), STROKE)]),
      group(`voyant-${n}`, [el(3.4, 3.4, [-10, y]), fl(colorAt(act, d))]),
    )
  })
  return items
}

/** Secrets : une clé qui pivote un peu. */
function iconKey(act) {
  const turn = anim([[0, 0, 'linear'], [act, 0, 'out'], [act + 0.35, -14], [act + 0.8, 6], [act + 1.1, 0]])
  return [
    group(
      'cle',
      [el(14, 14, [-8, 0]), poly([[-1, 0], [16, 0]]), poly([[10, 0], [10, 6]]), poly([[15, 0], [15, 5]]), st(colorAt(act), STROKE)],
      { a: [-8, 0], p: [-8, 0], r: turn },
    ),
  ]
}

/** Tests : une fiole d'où montent deux bulles. */
function iconFlask(act) {
  const bubble = (x, y, d) =>
    group(
      `bulle-${d}`,
      [el(3.4, 3.4), fl(colorAt(act, d))],
      {
        p: anim([[0, [x, y], 'linear'], [act + d, [x, y], 'out'], [act + d + 0.9, [x, y - 10]], [RESET_FROM, [x, y - 10]], [RESET_TO, [x, y]]]),
        o: anim([[0, 0, 'linear'], [act + d, 0, 'out'], [act + d + 0.2, 100, 'linear'], [act + d + 0.7, 100, 'inOut'], [act + d + 0.95, 0]]),
      },
    )
  return [
    group('fiole', [poly([[-4.5, -15], [4.5, -15], [4.5, -5], [13, 11], [11, 16], [-11, 16], [-13, 11], [-4.5, -5]], true), st(colorAt(act), STROKE)]),
    group('liquide', [poly([[-8.5, 8], [8.5, 8]]), st(colorAt(act, 0.15), STROKE)]),
    bubble(-3, 12, 0.1),
    bubble(4, 11, 0.4),
  ]
}

/** DAST : un insecte qui se déplace (le bug que l'on cherche). */
function iconBug(act) {
  const crawl = anim([
    [0, [0, 0], 'linear'],
    [act, [0, 0], 'out'],
    [act + 0.25, [-3, 0]],
    [act + 0.6, [3, 0]],
    [act + 0.9, [-2, 0]],
    [act + 1.2, [0, 0]],
  ])
  return [
    group(
      'insecte',
      [
        el(14, 18, [0, 3]),
        el(9, 9, [0, -9]),
        poly([[-7, -1], [-14, -4]]),
        poly([[-7, 4], [-15, 4]]),
        poly([[-7, 9], [-14, 13]]),
        poly([[7, -1], [14, -4]]),
        poly([[7, 4], [15, 4]]),
        poly([[7, 9], [14, 13]]),
        poly([[-2, -13], [-5, -17]]),
        poly([[2, -13], [5, -17]]),
        poly([[0, -4], [0, 12]]),
        st(colorAt(act), 2),
      ],
      { p: crawl },
    ),
  ]
}

const ICONS = {
  tasks: iconTasks,
  code: iconCode,
  review: iconReview,
  rocket: iconRocket,
  magnifier: iconMagnifier,
  cube: iconCube,
  shield: iconShield,
  layers: iconLayers,
  servers: iconServers,
  key: iconKey,
  flask: iconFlask,
  bug: iconBug,
}

/* ── Une étape : badge + icône ─────────────────────── */

function stepLayer(i, center, iconName) {
  const act = ACTIVATE[i]
  const next = ACTIVATE[i + 1]
  const last = i === ACTIVATE.length - 1
  const k = (BADGE / 76) * 100 // les icônes suivent la taille du badge

  // à venir → en cours → passée → retour au calme
  const opacity = [[0, FUTURE, 'linear'], [act, FUTURE, 'out'], [act + 0.4, CURRENT, 'linear']]
  if (!last) opacity.push([next, CURRENT], [next + 0.5, PAST, 'linear'])
  opacity.push([RESET_FROM, last ? CURRENT : PAST], [RESET_TO, FUTURE])

  // un léger grossissement tant que l'étape est en cours
  const scale = [[0, [100, 100, 100], 'linear'], [act, [100, 100, 100], 'out'], [act + 0.45, [106, 106, 100], 'linear']]
  if (!last) scale.push([next, [106, 106, 100]], [next + 0.5, [100, 100, 100]])
  else scale.push([RESET_FROM, [106, 106, 100]], [RESET_TO, [100, 100, 100]])

  // halo discret autour de l'étape en cours
  const glowOpacity = [[0, 0, 'linear'], [act, 0, 'out'], [act + 0.5, 12, 'linear']]
  if (!last) glowOpacity.push([next, 12], [next + 0.5, 0])
  else glowOpacity.push([RESET_FROM, 12], [RESET_TO, 0])

  const borderOpacity = anim([[0, 18, 'linear'], [act, 18, 'out'], [act + 0.4, 85, 'linear'], [RESET_FROM, 85], [RESET_TO, 18]])

  return layer(
    `etape-${i + 1}`,
    [
      group('halo', [rc(BADGE + 20, BADGE + 20, 28), fl(ACCENT, anim(glowOpacity))]),
      group('badge', [rc(BADGE, BADGE, 20), st(colorAt(act), 1.6, borderOpacity), fl(INK, 5)]),
      group('icone', ICONS[iconName](act), { s: [k, k] }),
    ],
    { p: center, s: anim(scale), o: anim(opacity) },
  )
}

/* ── Fil entre deux étapes + bille ─────────────────── */

function linkLayers(h, from, to, dir, vertical) {
  const arrive = ACTIVATE[h + 1]
  const depart = arrive - TRAVEL_S
  const A = add(from, mul(dir, BADGE / 2 + GAP))
  const B = sub(to, mul(dir, BADGE / 2 + GAP))
  const mid = mul(add(A, B), 0.5)
  const midTime = depart + TRAVEL_S / 2

  const arrowOpacity = anim([[0, 22, 'linear'], [midTime, 22, 'out'], [midTime + 0.3, 90, 'linear'], [RESET_FROM, 90], [RESET_TO, 22]])
  const base = layer(`fil-${h + 1}`, [
    group('trait', [poly([A, B]), st(INK, 2, 12)]),
    group('fleche', [poly([[-3.5, -4.5], [3.5, 0], [-3.5, 4.5]], true), fl(colorAt(midTime - 0.2), arrowOpacity)], {
      p: mid,
      r: vertical ? 90 : 0,
    }),
  ])

  const trimEnd = anim([[0, 0, 'linear'], [depart, 0, 'inOut'], [arrive, 100]])
  const lineOpacity = anim([[0, 0, 'linear'], [depart, 0, 'linear'], [depart + 0.05, 100, 'linear'], [RESET_FROM, 100], [RESET_TO, 0]])
  const progress = layer(`fil-${h + 1}-progression`, [group('trait', [poly([A, B]), tm(trimEnd), st(ACCENT, 2, lineOpacity)])])

  const position = anim([[0, [A[0], A[1], 0], 'linear'], [depart, [A[0], A[1], 0], 'inOut'], [arrive, [B[0], B[1], 0]]])
  const size = anim([
    [0, [0, 0, 100], 'linear'],
    [depart - 0.25, [0, 0, 100], 'out'],
    [depart, [100, 100, 100], 'linear'],
    [arrive - 0.05, [100, 100, 100], 'inOut'],
    [arrive + 0.15, [0, 0, 100]],
  ])
  const token = layer(
    `bille-${h + 1}`,
    [group('halo', [el(28, 28), fl(ACCENT, 18)]), group('bille', [el(12, 12), fl(ACCENT)])],
    { p: position, s: size },
  )
  return { base, progress, token }
}

/* ── Assemblage ────────────────────────────────────── */

function build(chain, orientation) {
  IND = 0
  const n = chain.icons.length
  const vertical = orientation === 'v'
  const spacing = vertical ? chain.rowV : W_H / n
  const W = vertical ? W_V : W_H
  const H = vertical ? chain.rowV * n : H_H
  const dir = vertical ? [0, 1] : [1, 0]
  const centers = chain.icons.map((_, i) =>
    vertical ? [W / 2, spacing / 2 + i * spacing] : [spacing / 2 + i * spacing, H / 2],
  )

  const links = centers.slice(0, -1).map((c, h) => linkLayers(h, c, centers[h + 1], dir, vertical))
  const steps = centers.map((c, i) => stepLayer(i, c, chain.icons[i]))

  // anneau discret quand la dernière étape est atteinte
  const done = ACTIVATE[n - 1]
  const pulse = layer(
    'succes',
    [group('anneau', [rc(BADGE + 4, BADGE + 4, 24), st(ACCENT, 2, anim([[0, 0, 'linear'], [done + 0.1, 0, 'out'], [done + 0.22, 55, 'out'], [done + 1.1, 0]]))])],
    {
      p: centers[n - 1],
      s: anim([[0, [100, 100, 100], 'linear'], [done + 0.1, [100, 100, 100], 'out'], [done + 1.1, [155, 155, 100]]]),
    },
  )

  // le premier calque est dessiné au-dessus des suivants
  const layers = [
    ...links.map((l) => l.token),
    pulse,
    ...[...steps].reverse(),
    ...links.map((l) => l.progress),
    ...links.map((l) => l.base),
  ]

  return {
    v: '5.7.4',
    fr: FR,
    ip: 0,
    op: f(LOOP_S),
    w: W,
    h: H,
    nm: `${chain.name}-${orientation}`,
    ddd: 0,
    assets: [],
    layers,
    markers: [{ tm: f(POSTER_S), cm: 'poster', dr: 0 }],
  }
}

mkdirSync(OUT, { recursive: true })
const manifest = {}
for (const [name, chain] of Object.entries(CHAINS)) {
  chain.name = name
  setup(chain)
  manifest[name] = { steps: chain.icons.length }
  for (const o of ['h', 'v']) {
    const doc = build(chain, o)
    manifest[name][o] = { w: doc.w, h: doc.h }
    const file = resolve(OUT, `${name}-${o}.json`)
    writeFileSync(file, JSON.stringify(doc, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)))
    console.log(`${name}-${o}.json  ${(statSync(file).size / 1024).toFixed(1)} Ko  (${doc.layers.length} calques, ${(doc.op / FR).toFixed(1)} s)`)
  }
}
writeFileSync(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
