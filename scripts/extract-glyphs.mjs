// Extrait les contours des lettres que les animations Lottie dessinent en formes
// vectorielles (ainsi le texte d'une animation est autonome : aucune police à charger).
//
// Police : Bricolage Grotesque, graisses 500 et 700, sous-ensemble latin
// (SIL Open Font License 1.1 : l'incorporation des contours est permise).
//
//   npm i --no-save opentype.js @fontsource/bricolage-grotesque
//   node scripts/extract-glyphs.mjs
//
// Écrit scripts/fonts/bricolage-grotesque.glyphs.json (contours normalisés : 1 = 1 em,
// origine sur la ligne de base, y vers le bas). Si une animation a besoin d'un
// caractère absent de CHARS, l'ajouter ici et relancer.

import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(resolve(process.cwd(), 'noop.js'))
const opentype = require('opentype.js')

const FONT_FILES = resolve(process.cwd(), 'node_modules/@fontsource/bricolage-grotesque/files')
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), 'fonts/bricolage-grotesque.glyphs.json')
const WEIGHTS = [500, 700]
const CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,:;!?-–…éèêàâôîùç/'

const round = (n) => Math.round(n * 10000) / 10000

const result = {}
for (const weight of WEIGHTS) {
  const file = readFileSync(`${FONT_FILES}/bricolage-grotesque-latin-${weight}-normal.woff`)
  const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  const em = font.unitsPerEm
  const glyphs = {}

  for (const ch of CHARS) {
    const glyph = font.charToGlyph(ch)
    if (!glyph || glyph.index === 0) {
      console.warn(`absent de la police (graisse ${weight}) : ${JSON.stringify(ch)}`)
      continue
    }
    // commandes en unités de la police, y vers le bas ; les courbes quadratiques
    // deviennent des cubiques pour que le générateur ne gère que M / L / C / Z
    const path = glyph.getPath(0, 0, em)
    const d = []
    let cx = 0
    let cy = 0
    for (const c of path.commands) {
      if (c.type === 'M') {
        d.push(['M', round(c.x / em), round(c.y / em)])
        cx = c.x
        cy = c.y
      } else if (c.type === 'L') {
        d.push(['L', round(c.x / em), round(c.y / em)])
        cx = c.x
        cy = c.y
      } else if (c.type === 'Q') {
        const c1x = cx + (2 / 3) * (c.x1 - cx)
        const c1y = cy + (2 / 3) * (c.y1 - cy)
        const c2x = c.x + (2 / 3) * (c.x1 - c.x)
        const c2y = c.y + (2 / 3) * (c.y1 - c.y)
        d.push(['C', round(c1x / em), round(c1y / em), round(c2x / em), round(c2y / em), round(c.x / em), round(c.y / em)])
        cx = c.x
        cy = c.y
      } else if (c.type === 'C') {
        d.push(['C', round(c.x1 / em), round(c.y1 / em), round(c.x2 / em), round(c.y2 / em), round(c.x / em), round(c.y / em)])
        cx = c.x
        cy = c.y
      } else if (c.type === 'Z') {
        d.push(['Z'])
      }
    }
    glyphs[ch] = { adv: round(glyph.advanceWidth / em), d }
  }
  result[weight] = { ascender: round(font.ascender / em), descender: round(font.descender / em), glyphs }
}

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(result))
console.log(`${OUT}  (${WEIGHTS.map((w) => `${w}: ${Object.keys(result[w].glyphs).length} lettres`).join(', ')})`)
