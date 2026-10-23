/**
 * Convertit les partitions MIDI de scripts/piano/sources/ en notes pour le piano 3D
 * (src/data/piano/<id>.json). À relancer après avoir ajouté ou changé un fichier :
 *   node scripts/piano/build-pieces.mjs
 *
 * Format de sortie : { duration, notes: [[début, durée touche, durée son, note MIDI, vélocité]] }
 * (temps en secondes). « durée touche » sert à l'animation, « durée son » ajoute la pédale.
 *
 * Seule la partition du domaine public est versionnée ; les arrangements de fans restent en
 * local (voir .gitignore) : on les retélécharge depuis l'adresse indiquée dans PIECES.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { Midi } = require('@tonejs/midi')

const DIR = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(DIR, '..', '..', 'src', 'data', 'piano')

/** Tessiture du piano 3D : 88 touches, du la 0 (21) au do 8 (108) */
const LOW = 21
const HIGH = 108

const PIECES = [
  {
    id: 'gymnopedie-1',
    file: 'gymnopedie-1.mid',
    url: 'https://www.ibiblio.org/mutopia/ftp/SatieE/gymnopedie_1/gymnopedie_1.mid',
    // Mutopia écrit la pièce avec une reprise et deux fins, que son MIDI ne déroule pas
    // (A, fin 1, fin 2 à la suite). On reconstitue l'ordre joué : A, fin 1, A, fin 2.
    // Mesures de 3 noires à 60 à la noire dans le fichier ; « Lent et douloureux » ≈ 70.
    sections: [
      [0, 31],
      [31, 39],
      [0, 31],
      [39, 47],
    ],
    beatsPerBar: 3,
    sourceBpm: 60,
    bpm: 70,
    // pédale changée à chaque mesure, comme on la joue
    pedal: 'bar',
    // le fichier joue tout au maximum ; la pièce est indiquée pianissimo
    gain: 0.62,
  },
  {
    // « Fallen Down » par Mrshadowcat sur VGMusic (nom de fichier trompeur sur le site)
    id: 'fallen-down',
    file: 'fallen-down.mid',
    url: 'https://www.vgmusic.com/music/computer/microsoft/windows/Undertale-Toriels_Theme.mid',
  },
  {
    // « Windmill Hut (3) » par Chris Russo (Metal Master) sur VGMusic
    id: 'song-of-storms',
    file: 'song-of-storms.mid',
    url: 'https://www.vgmusic.com/music/console/nintendo/n64/sngofstrms.mid',
  },
  {
    // « Not Tomorrow 1 (v3.0) » par Nicholas Rees sur VGMusic : le thème de Lisa (Silent Hill).
    // Arrangement d'ensemble ramené au piano : arpège de la guitare à la main gauche, mélodie
    // du hautbois doublée à l'octave par l'orgue à la main droite ; on laisse le contre-arpège
    // aigu (cristal), qui surchargerait le clavier.
    id: 'lisa',
    file: 'lisa.mid',
    url: 'https://www.vgmusic.com/music/console/sony/ps1/Nottomorrow1.mid',
    tracks: [0, 1, 3],
    // le fichier commence par près de 3 s de silence
    trimStart: true,
    gain: 0.85,
  },
]

const round = (x) => Math.round(x * 1000) / 1000

/** Toutes les notes jouables (sans les percussions, et seulement les pistes `tracks` si précisées), ramenées dans la tessiture du piano */
function readNotes(file, tracks) {
  const midi = new Midi(fs.readFileSync(path.join(DIR, 'sources', file)))
  const notes = []
  for (const [i, track] of midi.tracks.entries()) {
    if (tracks && !tracks.includes(i)) continue
    if (track.instrument.percussion || track.channel === 9) continue
    for (const n of track.notes) {
      let m = n.midi
      while (m < LOW) m += 12
      while (m > HIGH) m -= 12
      notes.push({ t: n.time, d: n.duration, m, v: n.velocity })
    }
  }
  return notes.sort((a, b) => a.t - b.t || a.m - b.m)
}

/** Une même touche ne peut pas sonner deux fois à la fois : doublons fusionnés, chevauchements coupés */
function dedupe(notes) {
  const byKey = new Map()
  const out = []
  for (const n of notes) {
    const prev = byKey.get(n.m)
    if (prev && n.t - prev.t < 0.03) {
      prev.d = Math.max(prev.d, n.d)
      prev.v = Math.max(prev.v, n.v)
      continue
    }
    if (prev && prev.t + prev.d > n.t) prev.d = Math.max(0.05, n.t - prev.t - 0.01)
    byKey.set(n.m, n)
    out.push(n)
  }
  return out
}

function build(piece) {
  if (!fs.existsSync(path.join(DIR, 'sources', piece.file))) {
    console.log(`${piece.id} : sources/${piece.file} absent, JSON existant conservé (à retélécharger depuis ${piece.url})`)
    return
  }
  let notes = readNotes(piece.file, piece.tracks)
  if (piece.trimStart && notes.length) {
    const t0 = notes[0].t
    notes = notes.map((n) => ({ ...n, t: n.t - t0 }))
  }

  // déroulé des reprises (en mesures du fichier source)
  if (piece.sections) {
    const barSec = (piece.beatsPerBar * 60) / piece.sourceBpm
    const unfolded = []
    let offset = 0
    for (const [b0, b1] of piece.sections) {
      const t0 = b0 * barSec
      const t1 = b1 * barSec
      for (const n of notes) {
        if (n.t >= t0 - 1e-6 && n.t < t1 - 1e-6) {
          unfolded.push({ ...n, t: n.t - t0 + offset, d: Math.min(n.d, t1 - n.t) })
        }
      }
      offset += t1 - t0
    }
    notes = unfolded
  }

  // tempo d'interprétation
  const scale = piece.bpm && piece.sourceBpm ? piece.sourceBpm / piece.bpm : 1
  notes = notes.map((n) => ({ ...n, t: n.t * scale, d: n.d * scale }))
  notes = dedupe(notes.sort((a, b) => a.t - b.t || a.m - b.m))

  // pédale : chaque note sonne au moins jusqu'à la fin de sa mesure
  const barOut = piece.pedal === 'bar' ? ((piece.beatsPerBar * 60) / piece.bpm) : 0
  const rows = notes.map((n) => {
    let s = n.d
    if (barOut) {
      const barEnd = (Math.floor(n.t / barOut + 1e-6) + 1) * barOut
      s = Math.max(n.d, barEnd - n.t)
    }
    const v = Math.min(1, (0.3 + 0.7 * n.v) * (piece.gain ?? 1))
    return [round(n.t), round(n.d), round(s), n.m, Math.round(v * 100) / 100]
  })
  // la pédale ne doit pas faire sonner deux fois la même touche : le son s'arrête à la note suivante
  const nextOnKey = new Map()
  for (let i = rows.length - 1; i >= 0; i--) {
    const next = nextOnKey.get(rows[i][3])
    if (next !== undefined) rows[i][2] = round(Math.max(rows[i][1], Math.min(rows[i][2], next - rows[i][0] - 0.01)))
    nextOnKey.set(rows[i][3], rows[i][0])
  }
  const duration = round(Math.max(...rows.map((r) => r[0] + r[2])))
  fs.writeFileSync(path.join(OUT, `${piece.id}.json`), JSON.stringify({ duration, notes: rows }))
  const lo = Math.min(...rows.map((r) => r[3]))
  const hi = Math.max(...rows.map((r) => r[3]))
  console.log(`${piece.id} : ${rows.length} notes, ${Math.round(duration)} s, touches ${lo}–${hi}`)
}

fs.mkdirSync(OUT, { recursive: true })
PIECES.forEach(build)
