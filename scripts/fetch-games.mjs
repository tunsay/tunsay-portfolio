// Récupère dans IGDB les infos du top 10 de scripts/top-games.json.
//
//   node scripts/fetch-games.mjs           → affiche un aperçu des données (rien n'est écrit)
//   node scripts/fetch-games.mjs --write   → télécharge les images dans src/assets/games/
//                                            et génère src/data/games.generated.ts
//
// Le mode --write a besoin de ffmpeg (préparation des logos) et d'identifiants IGDB
// (scripts/igdb.env). Le site, lui, n'appelle jamais IGDB : il ne lit que les fichiers
// générés. Ni le Client ID, ni le secret, ni le jeton ne sont écrits dans ces fichiers.
//
// Par jeu, scripts/top-games.json donne l'entrée IGDB retenue (igdbId : IGDB a une entrée
// par version, original / remaster / compilation…) et, si besoin, des corrections :
//   title, platform, year, publisher, developer  (chaînes)
// et le fond du jeu (`bg`) : "art" = illustration paysage IGDB en plein écran, "cover" = jaquette
// entière en bandeau sur son propre fond flouté (défaut). Seule l'image utilisée est téléchargée.
// Quand `developer` est un nom raccourci (« Capcom » au lieu de « Capcom Production Studio 4 »),
// le logo est celui de l'entreprise de ce nom dans IGDB ; on garde le plus grand des logos
// disponibles (marque ou studio d'origine).

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { igdb, imageUrl } from './igdb-client.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const OUT_ASSETS = resolve(ROOT, 'src/assets/games')
const OUT_TS = resolve(ROOT, 'src/data/games.generated.ts')
const TOP = JSON.parse(readFileSync(resolve(HERE, 'top-games.json'), 'utf8'))

const FIELDS = `name, slug, first_release_date, game_type.type,
  platforms.name,
  release_dates.date, release_dates.platform.name,
  cover.image_id, cover.width, cover.height,
  artworks.image_id, artworks.width, artworks.height, artworks.artwork_type.name,
  screenshots.image_id, screenshots.width, screenshots.height,
  involved_companies.developer, involved_companies.publisher,
  involved_companies.company.name,
  involved_companies.company.logo.image_id, involved_companies.company.logo.width, involved_companies.company.logo.height`

/** Noms plus lisibles que ceux d'IGDB */
const PRETTY = { 'PC (Microsoft Windows)': 'PC' }
const pretty = (name) => PRETTY[name] ?? name

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const logoOf = (l) => (l ? { imageId: l.image_id, width: l.width, height: l.height } : null)
const biggest = (...logos) => logos.filter(Boolean).sort((a, b) => b.width - a.width)[0] ?? null
const slugify = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Première sortie : date la plus ancienne, et plateformes sorties ce jour-là. */
function firstRelease(game) {
  const dated = (game.release_dates ?? []).filter((r) => r.date && r.platform)
  if (!dated.length) {
    return { year: game.first_release_date ? new Date(game.first_release_date * 1000).getUTCFullYear() : null, platforms: [] }
  }
  const min = Math.min(...dated.map((r) => r.date))
  return {
    date: new Date(min * 1000).toISOString().slice(0, 10),
    year: new Date(min * 1000).getUTCFullYear(),
    platforms: [...new Set(dated.filter((r) => r.date === min).map((r) => pretty(r.platform.name)))],
  }
}

/** Entreprises ayant ce rôle ('developer' ou 'publisher'), avec leur logo s'il existe. */
function companies(game, role) {
  return (game.involved_companies ?? [])
    .filter((c) => c[role] && c.company?.name)
    .map((c) => ({ name: c.company.name, logo: logoOf(c.company.logo) }))
}

/**
 * Visuels paysage utilisables en fond plein écran. IGDB range ses « artworks » par type :
 * on écarte les logos du jeu, les icônes et les croquis, et on garde l'illustration
 * (« Key art without logo », puis « Artwork », puis « Key art with logo »), puis les captures
 * d'écran en dernier recours. Il faut au moins 1280 px de large et un format de 1,3 à 2,4
 * (le reste est rogné à l'affichage) ; à type égal, le plus grand d'abord.
 */
const ART_TYPES = ['Key art without logo', 'Artwork', 'Key art with logo']

function landscapeArt(game) {
  const arts = (game.artworks ?? [])
    .filter((a) => ART_TYPES.includes(a.artwork_type?.name))
    .map((a) => ({ kind: a.artwork_type.name, order: ART_TYPES.indexOf(a.artwork_type.name), ...a }))
  const shots = (game.screenshots ?? []).map((c) => ({ kind: 'capture', order: ART_TYPES.length, ...c }))
  return [...arts, ...shots]
    .filter((a) => a.width >= 1280 && a.width / a.height >= 1.3 && a.width / a.height <= 2.4)
    .sort((a, b) => a.order - b.order || b.width - a.width)
    .map((a) => ({ kind: a.kind, imageId: a.image_id, width: a.width, height: a.height }))
}

/** Logos des entreprises portant un nom raccourci (ex. « Capcom ») : le plus net de chaque nom. */
async function logosByName(names) {
  if (!names.length) return new Map()
  await sleep(300)
  const rows = await igdb(
    'companies',
    `fields name, logo.image_id, logo.width, logo.height;
     where name = (${names.map((n) => `"${n}"`).join(',')}); limit 50;`
  )
  const out = new Map()
  for (const r of rows) {
    const best = out.get(r.name)
    if (r.logo && (!best || r.logo.width > best.width)) out.set(r.name, logoOf(r.logo))
  }
  return out
}

export async function collect() {
  const rows = await igdb('games', `fields ${FIELDS}; where id = (${TOP.map((t) => t.igdbId).join(',')}); limit 50;`)
  const byId = new Map(rows.map((g) => [g.id, g]))
  const brandLogos = await logosByName([...new Set(TOP.map((t) => t.developer).filter(Boolean))])

  return TOP.map((t) => {
    const g = byId.get(t.igdbId)
    if (!g) throw new Error(`Entrée IGDB #${t.igdbId} introuvable (top ${t.rank})`)
    const first = firstRelease(g)
    const devs = companies(g, 'developer')
    const pubs = companies(g, 'publisher')
    const studio = t.developer
      ? devs.find((d) => d.name === t.developer)
      : [...devs].sort((a, b) => (b.logo?.width ?? 0) - (a.logo?.width ?? 0))[0]
    const developer = t.developer ?? studio?.name ?? null
    // logo : le plus grand entre celui de la marque (nom raccourci) et ceux des studios d'origine
    const logo = biggest(t.developer && brandLogos.get(t.developer), studio?.logo, ...devs.map((d) => d.logo))
    return {
      rank: t.rank,
      igdbId: g.id,
      igdbName: g.name,
      type: g.game_type?.type,
      slug: g.slug,
      title: t.title ?? g.name,
      platform: t.platform ?? (first.platforms.join(' / ') || null),
      year: t.year ?? first.year,
      publisher: t.publisher ?? pubs[0]?.name ?? null,
      developer,
      developerFullName: devs.map((d) => d.name).join(' / '),
      developerLogo: logo,
      cover: g.cover ? { imageId: g.cover.image_id, width: g.cover.width, height: g.cover.height } : null,
      art: landscapeArt(g),
      bg: t.bg ?? 'cover',
    }
  })
}

/* ── Mode --write : images et fichier de données ─────────────────────────── */

const ffmpeg = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 256 * 1024 * 1024 })

function probe(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file]).toString().trim()
  const [width, height] = out.split('x').map(Number)
  return { width, height }
}

/** Plan alpha de l'image (0 = transparent, 255 = opaque), à sa taille d'origine. */
function alphaPlane(file) {
  const { width, height } = probe(file)
  const data = ffmpeg(['-i', file, '-vf', 'format=rgba,alphaextract', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'])
  return { data, width, height }
}

/** Opacité minimale, et rectangle englobant les pixels visibles. */
function alphaStats({ data, width, height }, threshold = 24) {
  let min = 255
  let x0 = width, y0 = height, x1 = -1, y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[y * width + x]
      if (a < min) min = a
      if (a > threshold) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  return { min, box: x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } }
}

/**
 * Logo prêt à afficher : PNG transparent, rogné, 480×120 au plus.
 * Beaucoup de logos IGDB sont faits pour un fond blanc : quand le fond est opaque,
 * on le retire (la transparence est déduite de la luminance, l'encre reste en l'état).
 */
function prepareLogo(buf, dest) {
  const ext = buf[0] === 0x89 && buf[1] === 0x50 ? 'png' : buf[0] === 0xff && buf[1] === 0xd8 ? 'jpg' : 'bin'
  const tmp = join(tmpdir(), `igdb-logo-${process.pid}-${Math.random().toString(36).slice(2)}`)
  const src = `${tmp}.${ext}`
  const norm = `${tmp}-norm.png`
  writeFileSync(src, buf)
  try {
    let current = src
    const opaque = alphaStats(alphaPlane(src)).min >= 250
    if (opaque) {
      ffmpeg([
        '-i', src, '-filter_complex',
        "[0:v]format=rgba,split[a][b];[b]format=gray,lut=y='clip((255-val)*1.3-20,0,255)'[al];[a][al]alphamerge",
        norm,
      ])
      current = norm
    }
    const plane = alphaPlane(current)
    const { box } = alphaStats(plane)
    if (!box) throw new Error('logo entièrement transparent')
    const pad = 2
    const x = Math.max(0, box.x - pad)
    const y = Math.max(0, box.y - pad)
    const w = Math.min(plane.width - x, box.w + pad * 2)
    const h = Math.min(plane.height - y, box.h + pad * 2)
    ffmpeg([
      '-i', current, '-vf',
      `format=rgba,crop=${w}:${h}:${x}:${y},scale='min(480,iw)':'min(120,ih)':force_original_aspect_ratio=decrease:flags=lanczos,format=rgba`,
      '-frames:v', '1', dest,
    ])
    return { opaqueBackgroundRemoved: opaque }
  } finally {
    for (const f of [src, norm]) if (existsSync(f)) rmSync(f)
  }
}

/**
 * Un logo est « sombre » si une part notable de son encre a un contraste trop faible avec le
 * fond marine du site pour être lue telle quelle : le site l'affichera alors en blanc.
 */
function isDarkLogo(file) {
  const { width, height } = probe(file)
  const data = ffmpeg(['-i', file, '-vf', 'format=rgba', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'])
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const NAVY = 0.009 // luminance du fond #0a1730
  let ink = 0
  let unreadable = 0
  for (let i = 0; i < width * height; i++) {
    if (data[i * 4 + 3] < 128) continue
    ink++
    const L = 0.2126 * lin(data[i * 4]) + 0.7152 * lin(data[i * 4 + 1]) + 0.0722 * lin(data[i * 4 + 2])
    if ((L + 0.05) / (NAVY + 0.05) < 2.2) unreadable++
  }
  // plus d'un cinquième de l'encre illisible (texte noir sur une icône colorée, par exemple)
  return ink > 0 && unreadable / ink > 0.2
}

async function download(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Téléchargement impossible (HTTP ${res.status}) : ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

async function write(games) {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
  } catch {
    throw new Error('ffmpeg est introuvable : il sert à préparer les logos (installer ffmpeg et le mettre dans le PATH).')
  }
  mkdirSync(OUT_ASSETS, { recursive: true })
  mkdirSync(dirname(OUT_TS), { recursive: true })

  const written = new Set() // le dossier ne contient que des fichiers générés : ceux qui ne servent plus sont supprimés à la fin
  const imports = []
  const logoVars = new Map() // nom de développeur → { variable, width, height }
  const entries = []

  for (const g of games) {
    const slug = slugify(g.title)
    const rel = (file) => `../assets/games/${file}`

    // l'image du fond : illustration paysage (`bg: "art"`) ou jaquette (`bg: "cover"`),
    // 1080 px de haut au plus (IGDB agrandit les petites)
    const useArt = g.bg === 'art'
    if (useArt && !g.art[0]) {
      throw new Error(`Top ${g.rank} (${g.title}) : IGDB n'a pas d'illustration paysage, mettre "bg": "cover" dans top-games.json`)
    }
    const source = useArt ? g.art[0] : g.cover
    const imageFile = `${slug}-${useArt ? 'art' : 'cover'}.jpg`
    writeFileSync(join(OUT_ASSETS, imageFile), await download(imageUrl('1080p', source.imageId)))
    written.add(imageFile)
    const size = probe(join(OUT_ASSETS, imageFile))
    imports.push(`import image${g.rank} from '${rel(imageFile)}'`)
    const lowRes = source.width < 1600 && useArt

    // logo du développeur, partagé quand plusieurs jeux ont le même
    let logo = null
    if (g.developerLogo) {
      const key = g.developer
      if (!logoVars.has(key)) {
        const file = `logo-${slugify(key)}.png`
        const info = prepareLogo(await download(imageUrl('original', g.developerLogo.imageId, 'png')), join(OUT_ASSETS, file))
        written.add(file)
        const variable = `logo_${slugify(key).replace(/-/g, '_')}`
        imports.push(`import ${variable} from '${rel(file)}'`)
        logoVars.set(key, { variable, ...probe(join(OUT_ASSETS, file)), ...info, dark: isDarkLogo(join(OUT_ASSETS, file)) })
      }
      logo = logoVars.get(key)
    }

    entries.push(`  {
    rank: ${g.rank},
    igdbId: ${g.igdbId},
    title: ${JSON.stringify(g.title)},
    platform: ${JSON.stringify(g.platform)},
    year: ${g.year},
    publisher: ${JSON.stringify(g.publisher)},
    developer: ${JSON.stringify(g.developer)},
    developerLogo: ${logo ? `{ src: ${logo.variable}, width: ${logo.width}, height: ${logo.height}, dark: ${logo.dark} }` : 'null'},
    background: '${useArt ? 'art' : 'cover'}',
    image: { src: image${g.rank}, width: ${size.width}, height: ${size.height}, sourceWidth: ${source.width}${lowRes ? ', lowRes: true' : ''} },
  },`)
    console.log(`  top ${String(g.rank).padStart(2)} · ${g.title} — ${useArt ? 'illustration' : 'jaquette'} ${size.width}×${size.height}${lowRes ? ' (source faible)' : ''}`)
    await sleep(120)
  }

  // affichage du 10 au 1
  entries.reverse()
  const ts = `// Fichier GÉNÉRÉ par scripts/fetch-games.mjs (node scripts/fetch-games.mjs --write) : ne pas modifier à la main.
// Contient uniquement des informations publiques sur les jeux ; aucun identifiant IGDB.

${imports.join('\n')}

export interface GameImage {
  src: string
  width: number
  height: number
  /** Largeur du fichier d'origine chez IGDB (les petites images sont agrandies) */
  sourceWidth: number
  /** Illustration de moins de 1600 px de large à l'origine */
  lowRes?: boolean
}

export interface GameEntry {
  rank: number
  igdbId: number
  title: string
  platform: string
  year: number
  publisher: string
  developer: string
  /** dark : trop sombre pour le fond marine du site, à afficher en blanc */
  developerLogo: { src: string; width: number; height: number; dark: boolean } | null
  /** art : illustration paysage en plein écran · cover : jaquette entière en bandeau */
  background: 'art' | 'cover'
  image: GameImage
}

/** Du dernier (n° 10) au premier (n° 1) */
export const games: GameEntry[] = [
${entries.join('\n')}
]

export const IGDB_CREDIT = 'Données et images : IGDB'
`
  for (const f of readdirSync(OUT_ASSETS)) {
    if (!written.has(f)) {
      rmSync(join(OUT_ASSETS, f))
      console.log(`  supprimé (plus utilisé) : ${f}`)
    }
  }
  writeFileSync(OUT_TS, ts)
  console.log(`\nÉcrit : ${OUT_TS.replace(ROOT, '.')} et ${OUT_ASSETS.replace(ROOT, '.')}/`)
  for (const [name, l] of logoVars) {
    console.log(`  logo ${name} : ${l.width}×${l.height}${l.opaqueBackgroundRemoved ? ' (fond blanc retiré)' : ''}${l.dark ? ' — sombre → blanc' : ''}`)
  }
}

/* ── Exécution en ligne de commande ──────────────────────────────────────── */

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const games = await collect()
  if (process.argv.includes('--write')) {
    await write(games)
  } else {
    for (const g of games) {
      console.log(`\nTop ${g.rank} — ${g.title}   [IGDB #${g.igdbId} « ${g.igdbName} », ${g.type}]`)
      console.log(`  ${g.platform} · ${g.year} · éditeur : ${g.publisher} · développeur : ${g.developer}${g.developerFullName !== g.developer ? ` (IGDB : ${g.developerFullName})` : ''}`)
      console.log(`  logo développeur : ${g.developerLogo ? `${g.developerLogo.width}×${g.developerLogo.height}` : 'AUCUN'}`)
      console.log(`  jaquette : ${g.cover ? `${g.cover.width}×${g.cover.height}` : 'AUCUNE'}`)
      console.log(`  visuels paysage IGDB : ${g.art.length ? `${g.art.length}, le plus grand : ${g.art[0].kind} ${g.art[0].width}×${g.art[0].height}` : 'aucun'}`)
    }
  }
}
