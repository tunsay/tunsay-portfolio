// Génère l'animation Lottie qui illustre le Sound Randomizer (aucun son : tout est visuel).
//
//   node scripts/build-sound-lottie.mjs
//
// Écrit src/assets/lottie/sound.json. Un curseur déroule tout le parcours, puis le programme
// continue seul (~22 s) :
//   1. il règle l'intervalle (glisse la poignée du maximum)
//   2. il clique sur « Choisir un dossier » ; une fenêtre s'ouvre, il choisit « Musique »
//      puis valide : la liste des pistes se charge
//   3. il clique sur Play ; compte à rebours avec avertissement (« Un son va se lancer »),
//      tirage au sort d'une piste, lecture
//   4. sans rien toucher : un nouveau compte à rebours (de durée différente) repart, une autre
//      piste est tirée au sort et jouée automatiquement
// Le texte est dessiné en formes vectorielles (voir extract-glyphs.mjs) : l'animation
// est autonome, sans police à charger.

import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  anim,
  el,
  f,
  fl,
  font,
  group,
  layer as kitLayer,
  poly,
  rc,
  sh,
  st,
  textGroup,
  textWidth,
  tm,
  updateManifest,
  writeJson,
} from './lottie-kit.mjs'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/lottie')

/* ── Réglages ─────────────────────────────────────── */

const W = 480
const H = 540

const ACCENT = [1, 0.4196, 0.1725, 1] // #ff6b2c, l'accent du site
const INK = [0.93, 0.93, 0.93, 1] // #ededed, le texte du site
const DARK = [0.078, 0.078, 0.078, 1] // #141414, le fond du site

const body = font(500)
const bold = font(700)

const X0 = 44 // bords intérieurs de la carte
const X1 = 436
const TRACKS = 4
const rowY = (i) => 214 + 30 * i // centre de la i-ème piste

// Première partie, guidée par le curseur (secondes)
const T = {
  interval: 0.3,
  cursorIn: 0.7,
  grab: 1.55, // le curseur attrape la poignée du maximum...
  release: 2.55, // ... et la relâche
  folderClick: 3.4,
  dialogIn: 3.55,
  rowClick: 4.7,
  chooseClick: 5.7,
  dialogOut: 5.85,
  list: 6.3, // les pistes se chargent (+0,14 s chacune)
  playClick: 7.4,
  panel: 7.6,
}

// Ensuite, deux cycles identiques : compte à rebours → tirage au sort → lecture.
// Le second se lance tout seul, avec un délai différent (le délai est aléatoire).
const D = 0.7 // un chiffre toutes les 0,7 s
const STEP = 0.18 // la surbrillance saute d'une piste à l'autre
const PLAY = 2.4 // durée de lecture d'une piste

function plan(cycle, count) {
  cycle.count = count
  cycle.countEnd = count + cycle.digits.length * D
  cycle.draw = cycle.countEnd + 0.1
  cycle.landing = cycle.order[cycle.order.length - 1] // la piste tirée au sort
  cycle.land = cycle.draw + (cycle.order.length - 1) * STEP
  cycle.playing = cycle.land + 0.28
  cycle.end = cycle.playing + PLAY
  return cycle
}
const c1 = plan({ digits: [5, 4, 3, 2, 1], order: [0, 3, 1, 2] }, 8.0) // piste 3
const c2 = plan({ digits: [3, 2, 1], order: [1, 3, 2, 0] }, c1.end + 0.3) // piste 1, toute seule
const CYCLES = [c1, c2]

const LOOP = c2.end + 1.3 // durée d'une boucle
const FADE = [c2.end + 0.3, c2.end + 0.9] // tout s'efface avant de recommencer
const POSTER = c2.playing + 0.9 // image figée : la 2e piste est jouée automatiquement

/* ── Outils propres à cette scène ─────────────────── */

const layer = (nm, shapes, opts = {}) => kitLayer(nm, shapes, { ...opts, op: f(LOOP) })

/** Opacité : cachée → visible à `tIn` → s'efface à `out`. */
const appear = (tIn, dur = 0.4, out = FADE) =>
  anim([[0, 0, 'linear'], [tIn, 0, 'out'], [tIn + dur, 100, 'linear'], [out[0], 100, 'inOut'], [out[1], 0]])

/** Opacité avec plusieurs fenêtres de visibilité : [[entrée, durée du fondu, début de sortie, fin de sortie], ...]. */
const windows = (list) => {
  const pts = [[0, 0, 'linear']]
  for (const [tIn, dur, o0, o1] of list) pts.push([tIn, 0, 'out'], [tIn + dur, 100, 'linear'], [o0, 100, 'inOut'], [o1, 0, 'linear'])
  return anim(pts)
}

/** Position : décalée de `dy` puis qui rejoint sa place. */
const rise = (tIn, dur = 0.4, dy = 10) =>
  anim([[0, [0, dy], 'linear'], [tIn, [0, dy], 'out'], [tIn + dur, [0, 0]]])

/** Appui sur un bouton : il s'enfonce un instant. */
const press = (t) =>
  anim([[0, [100, 100], 'linear'], [t, [100, 100], 'out'], [t + 0.1, [94, 94], 'inOut'], [t + 0.35, [100, 100]]])

const label = (str, x, y, opts = {}) => textGroup(body, str, { size: 15, x, y, color: INK, ...opts })

/** Valeur qui change à l'instant t (de `a` vers `b`), en fondu rapide. */
const swapAt = (t, a, b) => anim([[0, a, 'linear'], [t - 0.1, a, 'out'], [t + 0.1, b]])

/* ── Carte ────────────────────────────────────────── */

const card = layer('carte', [group('carte', [rc(448, 508, 28, [240, 270]), st(INK, 1.5, 10), fl(INK, 4)])])

/* ── 1. Intervalle : le curseur fait glisser le maximum ── */

const xMin = X0 + 0.1 * (X1 - X0)
const xMax = X0 + 0.8 * (X1 - X0) // maximum final : 100 s
const xStart = X0 + 0.45 * (X1 - X0) // maximum de départ : 40 s
const startRatio = ((xStart - xMin) / (xMax - xMin)) * 100

const handleMin = group('poignee-min', [el(18, 18, [xMin, 92]), st(ACCENT, 3), fl(INK)], {
  a: [xMin, 92],
  p: [xMin, 92],
  s: anim([[0, [0, 0], 'linear'], [0.5, [0, 0], 'out'], [0.75, [100, 100]]]),
})
// dessinée à sa position finale, la poignée du maximum part de 40 s et glisse jusqu'à 100 s
const handleMax = group('poignee-max', [el(18, 18, [xMax, 92]), st(ACCENT, 3), fl(INK)], {
  a: [xMax, 92],
  p: anim([[0, [xStart, 92], 'linear'], [T.grab, [xStart, 92], 'inOut'], [T.release, [xMax, 92]]]),
  s: anim([
    [0, [0, 0], 'linear'],
    [0.9, [0, 0], 'out'],
    [1.15, [100, 100], 'linear'],
    [T.grab, [100, 100], 'out'],
    [T.grab + 0.1, [120, 120], 'inOut'],
    [T.release, [120, 120], 'inOut'],
    [T.release + 0.2, [100, 100]],
  ]),
})

const interval = layer(
  'intervalle',
  [
    // le premier élément est dessiné au-dessus des suivants : poignées, puis plage, puis piste
    handleMin,
    handleMax,
    group(
      'plage',
      [poly([[xMin, 92], [xMax, 92]]), tm(anim([[0, 0, 'linear'], [0.5, 0, 'out'], [1.2, startRatio, 'linear'], [T.grab, startRatio, 'inOut'], [T.release, 100]])), st(ACCENT, 4)],
      { o: anim([[0, 0, 'linear'], [0.5, 0, 'out'], [0.52, 100]]) },
    ),
    group('piste', [poly([[X0, 92], [X1, 92]]), st(INK, 4, 14)]),
    label('intervalle', X0, 62, { opacity: 55, name: 'intervalle' }),
    label('10 s – 40 s', X1, 62, { anchor: 'end', name: 'valeurs-avant', transform: { o: swapAt(T.release, 100, 0) } }),
    label('10 s – 100 s', X1, 62, { anchor: 'end', name: 'valeurs', transform: { o: swapAt(T.release, 0, 100) } }),
  ],
  { o: appear(T.interval) },
)

/* ── 2. Commandes : dossier, play, stop ───────────── */

const outlineColor = (t0, t1) =>
  anim([[0, INK, 'linear'], [t0, INK, 'out'], [t0 + 0.15, ACCENT, 'linear'], [t1, ACCENT, 'inOut'], [t1 + 0.5, INK]])
const outlineOpacity = (t0, t1) =>
  anim([[0, 28, 'linear'], [t0, 28, 'out'], [t0 + 0.15, 100, 'linear'], [t1, 100, 'inOut'], [t1 + 0.5, 28]])

// Play et Stop sont grisés tant qu'aucun dossier n'est choisi (comme dans l'application)
const enabled = anim([[0, 40, 'linear'], [T.list - 0.1, 40, 'out'], [T.list + 0.3, 100]])

// Dans un groupe, le premier élément est dessiné au-dessus des suivants : le texte et
// l'icône viennent donc avant le cadre.
const folderButton = group(
  'bouton-dossier',
  [
    label('Choisir un dossier', 92, 151, { name: 'dossier' }),
    group('icone', [poly([[-9, -5], [-3, -5], [-1, -2], [9, -2], [9, 7], [-9, 7]], true), st(INK, 1.8, 70)], { p: [72, 146] }),
    group('cadre', [rc(212, 42, 21, [150, 146]), st(outlineColor(T.folderClick, T.folderClick + 1.2), 1.5, outlineOpacity(T.folderClick, T.folderClick + 1.2)), fl(INK, 4)]),
  ],
  { a: [150, 146], p: [150, 146], s: press(T.folderClick) },
)

const playButton = group(
  'bouton-play',
  [
    group('triangle', [poly([[-5, -8], [-5, 8], [9, 0]], true), fl(INK, 85)], { p: [291.5, 146] }),
    group('cadre', [
      rc(42, 42, 14, [290, 146]),
      st(outlineColor(T.playClick, 99), 1.5, outlineOpacity(T.playClick, 99)),
      fl(ACCENT, anim([[0, 0, 'linear'], [T.playClick, 0, 'out'], [T.playClick + 0.2, 16]])),
    ]),
  ],
  { a: [290, 146], p: [290, 146], s: press(T.playClick), o: enabled },
)

const stopButton = group(
  'bouton-stop',
  [group('carre', [rc(14, 14, 3.5, [342, 146]), fl(INK, 60)]), group('cadre', [rc(42, 42, 14, [342, 146]), st(INK, 1.5, 28), fl(INK, 4)])],
  { o: enabled },
)

const controls = layer('commandes', [folderButton, playButton, stopButton], { o: appear(T.interval + 0.4) })

/* ── 3. Liste de pistes ───────────────────────────── */

const note = (x, y) =>
  group(
    'note',
    [
      group('tete', [el(7.5, 5.5, [-1.5, 5]), fl(INK, 60)]),
      group('hampe', [poly([[2.2, 5], [2.2, -6], [6.6, -3.2]]), st(INK, 1.8, 60)]),
    ],
    { p: [x, y] },
  )

// À chaque tirage, la piste tirée passe en orange et les autres s'estompent ; tout revient à la normale ensuite
function rowStyle(i) {
  const color = [[0, INK, 'linear']]
  const opacity = [[0, 85, 'linear']]
  for (const c of CYCLES) {
    const chosen = i === c.landing
    opacity.push([c.land, 85, 'out'], [c.land + 0.2, chosen ? 100 : 40, 'linear'], [c.end, chosen ? 100 : 40, 'inOut'], [c.end + 0.3, 85, 'linear'])
    if (chosen) color.push([c.land, INK, 'out'], [c.land + 0.2, ACCENT, 'linear'], [c.end, ACCENT, 'inOut'], [c.end + 0.3, INK, 'linear'])
  }
  return { color: color.length > 1 ? anim(color) : INK, opacity: anim(opacity) }
}

const rows = []
for (let i = 0; i < TRACKS; i++) {
  const y = rowY(i)
  const tIn = T.list + 0.14 * i
  const style = rowStyle(i)
  rows.push(
    group(
      `piste-${i + 1}`,
      [
        note(58, y),
        textGroup(body, `piste ${i + 1}.mp3`, { size: 15, x: 76, y: y + 5, color: style.color, name: 'nom', transform: { o: style.opacity } }),
      ],
      { o: appear(tIn, 0.35), p: rise(tIn, 0.35) },
    ),
  )
}
const listLayer = layer('pistes', rows)

// la surbrillance parcourt les pistes une à une (tirage au sort) avant de s'arrêter sur la piste tirée
const highlightPos = anim([
  [0, [0, rowY(c1.order[0])], 'hold'],
  ...CYCLES.flatMap((c) => c.order.map((row, n) => [c.draw + n * STEP, [0, rowY(row)], 'hold'])),
])
const highlightAlpha = anim([
  [0, 16, 'linear'],
  [c1.land, 16, 'out'],
  [c1.land + 0.2, 24, 'linear'],
  [c1.end + 0.4, 24, 'hold'],
  [c2.draw - 0.1, 16, 'hold'],
  [c2.land, 16, 'out'],
  [c2.land + 0.2, 24],
])
const highlight = layer('surbrillance', [
  group('barre', [rc(392, 26, 9, [240, 0]), fl(ACCENT, highlightAlpha)], {
    p: highlightPos,
    o: windows(CYCLES.map((c) => [c.draw - 0.02, 0.02, c.end, c.end + 0.3])),
  }),
])

/* ── 4. Panneau d'état : attente, compte à rebours, tirage, lecture ── */

const panel = layer('panneau', [
  group('fond', [rc(392, 144, 22, [240, 432]), st(INK, 1.5, 9), fl(INK, 3.5)]),
  textGroup(body, 'Aucune piste en cours', {
    size: 16,
    x: 240,
    y: 438,
    anchor: 'middle',
    color: INK,
    opacity: 50,
    name: 'repos',
    transform: { o: anim([[0, 100, 'linear'], [T.panel - 0.2, 100, 'out'], [T.panel + 0.05, 0, 'linear'], [c2.end + 0.1, 0, 'out'], [c2.end + 0.5, 100]]) },
  }),
])

const RING = [108, 432]

// les chiffres sont partagés par les deux cycles (le second repart de 3 : le délai est aléatoire)
const digits = [5, 4, 3, 2, 1].map((n) => {
  const opacity = [[0, 0, 'hold']]
  const scale = [[0, [100, 100], 'linear']]
  for (const c of CYCLES) {
    const idx = c.digits.indexOf(n)
    if (idx < 0) continue
    const t = c.count + idx * D
    opacity.push([t, 100, 'hold'], [t + D, 0, 'hold'])
    scale.push([t, [122, 122], 'out'], [t + 0.22, [100, 100], 'linear'])
  }
  return textGroup(bold, String(n), {
    size: 46,
    x: RING[0],
    y: 448,
    anchor: 'middle',
    color: n >= 4 ? INK : ACCENT,
    name: `chiffre-${n}`,
    transform: { a: RING, p: RING, o: anim(opacity), s: anim(scale) },
  })
})

// l'avertissement clignote doucement : un son va se lancer
const speaker = group(
  'haut-parleur',
  [
    group('corps', [poly([[-6, -3], [-2, -3], [3, -7], [3, 7], [-2, 3], [-6, 3]], true), fl(ACCENT)]),
    group('onde-1', [sh([[6, -4], [6, 4]], [[0, 0], [3.5, -2]], [[3.5, 2], [0, 0]], false), st(ACCENT, 2)]),
    group('onde-2', [sh([[9, -7], [9, 7]], [[0, 0], [5, -4]], [[5, 4], [0, 0]], false), st(ACCENT, 2, 70)]),
  ],
  { p: [176, 452] },
)
const warnPoints = [[0, 0, 'linear']]
for (const c of CYCLES) {
  const w = c.count + c.digits.indexOf(3) * D // il apparaît avec le « 3 »
  warnPoints.push([w, 0, 'out'], [w + 0.25, 100, 'linear'])
  for (let t = w + 0.8, low = true; t < c.countEnd; t += 0.5, low = !low) warnPoints.push([t, low ? 55 : 100, 'inOut'])
  warnPoints.push([c.countEnd + 0.6, 0, 'hold'])
}
const warning = group(
  'avertissement',
  [speaker, textGroup(bold, 'Un son va se lancer', { size: 16, x: 202, y: 458, color: ACCENT, name: 'alerte' })],
  { o: anim(warnPoints) },
)

const ringEnds = anim([
  [0, 100, 'linear'],
  [c1.count, 100, 'linear'],
  [c1.countEnd, 0, 'hold'],
  [c2.count - 0.25, 100, 'linear'],
  [c2.count, 100, 'linear'],
  [c2.countEnd, 0],
])
const countdown = layer(
  'compte-a-rebours',
  [
    group('anneau-fond', [el(76, 76, RING), st(INK, 6, 12)]),
    group('anneau', [el(76, 76, RING), tm(ringEnds), st(ACCENT, 6)]),
    ...digits,
    label('prochain son dans', 166, 424, { opacity: 55, name: 'prochain' }),
    warning,
  ],
  {
    o: windows([
      [T.panel, 0.3, c1.countEnd + 0.1, c1.countEnd + 0.4],
      [c2.count - 0.2, 0.3, c2.countEnd + 0.1, c2.countEnd + 0.4],
    ]),
  },
)

// tirage au sort : un dé qui tourne
const diceAt = [240, 432]
const diceLayer = (c) =>
  layer(
    'tirage',
    [
      group(
        'de',
        [
          group('cadre', [rc(46, 46, 12, diceAt), st(ACCENT, 3)]),
          ...[[-11, -11], [11, -11], [0, 0], [-11, 11], [11, 11]].map(([dx, dy]) =>
            group('point', [el(6.5, 6.5, [diceAt[0] + dx, diceAt[1] + dy]), fl(ACCENT)]),
          ),
        ],
        {
          a: diceAt,
          p: diceAt,
          r: anim([[0, 0, 'linear'], [c.draw, 0, 'inOut'], [c.land, 360]]),
          s: anim([[0, [100, 100], 'linear'], [c.draw, [100, 100], 'out'], [c.draw + 0.2, [110, 110], 'inOut'], [c.land, [100, 100]]]),
        },
      ),
    ],
    { o: appear(c.draw - 0.1, 0.2, [c.land + 0.15, c.land + 0.4]) },
  )
const dice = [diceLayer(c1), diceLayer(c2)]

/* ── 5. Lecture : barres d'égaliseur, nom de la piste, progression ── */

const EQ = [0.42, 0.55, 0.36, 0.5, 0.46] // période de chaque barre
const EQ_HEIGHTS = [100, 38, 82, 30, 95, 48, 70, 34]
const bar = (k) => {
  const x = 78 + 18 * k
  const pts = [[0, [100, 30], 'linear']]
  for (const c of CYCLES) {
    pts.push([c.playing, [100, 30], 'inOut'])
    let t = c.playing + EQ[k]
    for (let j = 0; t < c.end + 0.1; j++, t += EQ[k]) pts.push([t, [100, EQ_HEIGHTS[(j + 2 * k) % EQ_HEIGHTS.length]], 'inOut'])
  }
  return group('barre', [rc(10, 52, 3, [x, 444]), fl(ACCENT)], { a: [x, 470], p: [x, 470], s: anim(pts) })
}

const progressEnds = [[0, 0, 'linear']]
for (const c of CYCLES) progressEnds.push([c.playing + 0.2, 0, 'linear'], [c.end - 0.1, 100, 'hold'])

const playing = layer(
  'lecture',
  [
    ...[0, 1, 2, 3, 4].map(bar),
    label('En cours', 178, 424, { opacity: 55, name: 'encours' }),
    ...CYCLES.map((c, n) =>
      textGroup(bold, `piste ${c.landing + 1}.mp3`, {
        size: 21,
        x: 178,
        y: 456,
        color: INK,
        name: `titre-${n + 1}`,
        transform: { o: windows([[c.playing, 0.2, c.end - 0.1, c.end + 0.1]]) },
      }),
    ),
    group('progression-fond', [poly([[178, 482], [412, 482]]), st(INK, 4, 12)]),
    group('progression', [poly([[178, 482], [412, 482]]), tm(anim(progressEnds)), st(ACCENT, 4)], {
      o: windows(CYCLES.map((c) => [c.playing + 0.2, 0.02, c.end, c.end + 0.1])),
    }),
  ],
  { o: windows(CYCLES.map((c) => [c.playing, 0.3, c.end, c.end + 0.3])) },
)

/* ── 6. « Automatique » : à partir du 2e cycle, plus personne ne touche à rien ── */

const AUTO_TEXT = { size: 13, right: 420, y: 385 }
const AUTO_GAP = 7 // espace entre l'icône et la première lettre
const AUTO_R = 6 // rayon de l'icône
// icône posée juste à gauche du mot : rayon + demi-trait (0,9) + espace
const AUTO = [AUTO_TEXT.right - textWidth(body, 'automatique', AUTO_TEXT.size) - AUTO_GAP - AUTO_R - 0.9, 381] // centre de l'icône
const autoArrowAngle = 288 // l'arc fait 80 % du cercle, pointe de flèche à son extrémité
const rad = (autoArrowAngle * Math.PI) / 180
const arrowAt = [AUTO[0] + AUTO_R * Math.sin(rad), AUTO[1] - AUTO_R * Math.cos(rad)]
const tangent = [Math.cos(rad), Math.sin(rad)] // sens de rotation (horaire) au point d'arrivée de l'arc
const arrowRot = (Math.atan2(tangent[1], tangent[0]) * 180) / Math.PI
const autoLayer = layer(
  'automatique',
  [
    textGroup(body, 'automatique', { size: AUTO_TEXT.size, x: AUTO_TEXT.right, y: AUTO_TEXT.y, anchor: 'end', color: INK, opacity: 60, name: 'automatique' }),
    group(
      'cycle',
      [
        group('arc', [el(12, 12, AUTO), tm(80), st(ACCENT, 1.8)]),
        group('pointe', [poly([[3.6, 0], [-2.4, -3], [-2.4, 3]], true), fl(ACCENT)], { p: arrowAt, r: arrowRot }),
      ],
      {
        a: AUTO,
        p: AUTO,
        r: anim([[0, 0, 'linear'], [c2.count - 0.2, 0, 'out'], [c2.end + 0.3, 360 * 3, 'linear']]),
      },
    ),
  ],
  { o: windows([[c2.count - 0.25, 0.3, c2.end, c2.end + 0.3]]) },
)

/* ── Fenêtre de sélection du dossier ──────────────── */

const DLG = [240, 262] // centre de la fenêtre
const dialogOpacity = anim([[0, 0, 'linear'], [T.dialogIn, 0, 'out'], [T.dialogIn + 0.25, 100, 'linear'], [T.dialogOut, 100, 'inOut'], [T.dialogOut + 0.25, 0]])
const dialogScale = anim([
  [0, [92, 92], 'linear'],
  [T.dialogIn, [92, 92], 'out'],
  [T.dialogIn + 0.3, [100, 100], 'linear'],
  [T.dialogOut, [100, 100], 'inOut'],
  [T.dialogOut + 0.25, [95, 95]],
])

const folderIcon = (x, y, color, opacity) =>
  group('dossier', [poly([[-8, -4.5], [-3, -4.5], [-1, -2], [8, -2], [8, 6], [-8, 6]], true), st(color, 1.7, opacity)], { p: [x, y] })

const FOLDERS = [
  { name: 'Documents', y: 214 },
  { name: 'Musique', y: 246 },
  { name: 'Images', y: 278 },
]
const PICK = 1 // « Musique »
const pickColor = anim([[0, INK, 'linear'], [T.rowClick, INK, 'out'], [T.rowClick + 0.12, ACCENT]])

const dialogRows = FOLDERS.map((d, i) =>
  group(`dossier-${d.name}`, [
    folderIcon(96, d.y, i === PICK ? pickColor : INK, i === PICK ? 100 : 55),
    textGroup(body, d.name, {
      size: 15,
      x: 116,
      y: d.y + 5,
      color: i === PICK ? pickColor : INK,
      opacity: i === PICK ? 100 : 75,
      name: 'nom',
    }),
  ]),
)

const dialogButtons = [
  group('bouton-annuler', [
    textGroup(body, 'Annuler', { size: 15, x: 252, y: 343, anchor: 'middle', color: INK, opacity: 80, name: 'annuler' }),
    group('cadre', [rc(92, 34, 12, [252, 338]), st(INK, 1.5, 28)]),
  ]),
  group(
    'bouton-choisir',
    [
      textGroup(bold, 'Choisir', { size: 15, x: 356, y: 343, anchor: 'middle', color: DARK, name: 'choisir' }),
      group('cadre', [rc(92, 34, 12, [356, 338]), fl(ACCENT)]),
    ],
    { a: [356, 338], p: [356, 338], s: press(T.chooseClick) },
  ),
]

const dialog = layer('fenetre', [
  // la fenêtre (premier élément = dessiné au-dessus des suivants)
  group(
    'fenetre',
    [
      ...dialogButtons,
      group('selection', [rc(332, 28, 9, [240, FOLDERS[PICK].y]), fl(ACCENT, 18)], {
        o: anim([[0, 0, 'linear'], [T.rowClick, 0, 'out'], [T.rowClick + 0.12, 100]]),
      }),
      ...dialogRows,
      group('separateur', [poly([[78, 190], [402, 190]]), st(INK, 1, 10)]),
      textGroup(bold, 'Dossier', { size: 16, x: 78, y: 176, color: INK, name: 'titre' }),
      group('ombre', [rc(372, 232, 20, [240, 272]), fl(DARK, 45)]),
      group('fond', [rc(372, 232, 20, DLG), st(INK, 1.5, 16), fl([0.145, 0.145, 0.155, 1])]),
    ],
    { a: DLG, p: DLG, s: dialogScale, o: dialogOpacity },
  ),
  // voile qui assombrit la carte derrière la fenêtre
  group('voile', [rc(448, 508, 28, [240, 270]), fl(DARK, 55)], { o: dialogOpacity }),
])

/* ── Curseur et clics ─────────────────────────────── */

// une trajectoire en arc léger entre deux points (poignées de la courbe)
function arc(from, to, bend = 0.14) {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const nx = -dy * bend
  const ny = dx * bend
  return {
    to: [dx * 0.3 + nx, dy * 0.3 + ny, 0],
    ti: [-dx * 0.3 + nx, -dy * 0.3 + ny, 0],
  }
}

// étapes du curseur : instant d'arrivée, instant de départ, point visé
const STOPS = [
  { at: 0, leave: T.cursorIn, p: [440, 505] },
  { at: 1.5, leave: T.release + 0.15, p: [xStart + 1, 94], drag: [xMax + 1, 94] }, // la poignée du maximum, qu'il fait glisser
  { at: 3.3, leave: T.folderClick + 0.45, p: [160, 150] }, // « Choisir un dossier »
  { at: 4.6, leave: T.rowClick + 0.2, p: [190, 247] }, // « Musique »
  { at: 5.6, leave: T.chooseClick + 0.4, p: [362, 340] }, // « Choisir »
  { at: 7.3, leave: T.playClick + 0.5, p: [292, 150] }, // Play
  { at: 8.4, leave: 99, p: [418, 330] }, // s'écarte : la suite se fait toute seule
]

const cursorPoints = []
let prev = null
for (const s of STOPS) {
  const end = s.drag ?? s.p
  if (prev) {
    // les deux poignées de la courbe vont sur le point de départ du trajet
    const seg = arc(prev.end, s.p)
    cursorPoints.push([prev.leave, [prev.end[0], prev.end[1], 0], 'inOut', seg])
    cursorPoints.push([s.at, [s.p[0], s.p[1], 0], 'inOut'])
  } else {
    cursorPoints.push([s.at, [s.p[0], s.p[1], 0], 'inOut'])
  }
  if (s.drag) {
    // maintenu enfoncé : le curseur accompagne la poignée de 40 s à 100 s
    cursorPoints.push([T.grab, [s.p[0], s.p[1], 0], 'inOut'])
    cursorPoints.push([T.release, [end[0], end[1], 0], 'inOut'])
  }
  s.end = end
  prev = s
}

// le curseur s'enfonce à chaque clic ; il reste enfoncé pendant le glissement
const pressed = [[0, [100, 100, 100], 'linear'], [T.grab, [100, 100, 100], 'out'], [T.grab + 0.1, [86, 86, 100], 'inOut'], [T.release, [86, 86, 100], 'inOut'], [T.release + 0.15, [100, 100, 100], 'inOut']]
for (const t of [T.folderClick, T.rowClick, T.chooseClick, T.playClick]) {
  pressed.push([t - 0.02, [100, 100, 100], 'out'], [t + 0.08, [84, 84, 100], 'inOut'], [t + 0.25, [100, 100, 100], 'inOut'])
}
const cursorScale = anim(pressed.sort((a, b) => a[0] - b[0]))

// pointeur classique, dont la pointe est l'origine du calque
const arrow = [[0, 0], [0, 16.5], [4.3, 12.6], [7.1, 19], [9.6, 17.9], [6.9, 11.6], [12.4, 11.6]]
const cursor = layer(
  'curseur',
  [
    group('pointeur', [poly(arrow, true), st(DARK, 1.4), fl(INK)]),
    group('ombre', [poly(arrow, true), fl(DARK, 45)], { p: [1.5, 2.2] }),
  ],
  {
    p: anim(cursorPoints),
    s: cursorScale,
    o: anim([[0, 0, 'linear'], [T.cursorIn - 0.25, 0, 'out'], [T.cursorIn + 0.1, 100, 'linear'], [8.0, 100, 'inOut'], [8.6, 0]]),
  },
)

// une onde à chaque clic
const ripple = (t, [x, y]) =>
  group('clic', [el(30, 30, [x, y]), st(ACCENT, 2.5)], {
    a: [x, y],
    p: [x, y],
    s: anim([[0, [30, 30], 'linear'], [t, [30, 30], 'out'], [t + 0.5, [190, 190]]]),
    o: anim([[0, 0, 'linear'], [t, 0, 'out'], [t + 0.02, 85, 'linear'], [t + 0.5, 0]]),
  })
const clicks = layer('clics', [
  ripple(T.grab, [xStart, 92]),
  ripple(T.folderClick, STOPS[2].p),
  ripple(T.rowClick, STOPS[3].p),
  ripple(T.chooseClick, STOPS[4].p),
  ripple(T.playClick, STOPS[5].p),
])

/* ── Assemblage ───────────────────────────────────── */

// le premier calque est dessiné au-dessus des suivants
const layers = [cursor, clicks, dialog, autoLayer, playing, ...dice, countdown, panel, listLayer, highlight, controls, interval, card]
// (lottie-web n'utilise la numérotation que comme identifiant)
layers.forEach((l, n) => {
  l.ind = n + 1
})

const doc = {
  v: '5.7.4',
  fr: 60,
  ip: 0,
  op: f(LOOP),
  w: W,
  h: H,
  nm: 'sound-randomizer',
  ddd: 0,
  assets: [],
  layers,
  markers: [{ tm: f(POSTER), cm: 'poster', dr: 0 }],
}

mkdirSync(OUT, { recursive: true })
writeJson(resolve(OUT, 'sound.json'), doc, `(${layers.length} calques, ${LOOP.toFixed(1)} s)`)
updateManifest(OUT, { sound: { w: W, h: H } })
