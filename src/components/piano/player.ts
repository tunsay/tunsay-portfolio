import type { PianoSynth, Voice } from './synth'
import type { FallingNote } from './keys'

/** [début, durée touche, durée son (avec pédale), note MIDI, vélocité 0–1] — voir scripts/piano */
export type NoteRow = [number, number, number, number, number]

export interface PieceData {
  duration: number
  notes: NoteRow[]
}

/** combien de temps à l'avance on programme les notes (un onglet en arrière-plan ralentit les minuteurs) */
const LOOKAHEAD = 1.2
const TICK_MS = 120

/**
 * Lit un morceau : les notes sont programmées un peu à l'avance sur l'horloge audio, et
 * l'animation demande à chaque image quelles touches sont enfoncées à cet instant.
 */
export class PiecePlayer {
  private start = 0
  private scheduled = 0
  private timer = 0
  private visualCursor = 0
  private down: NoteRow[] = []
  private fallCursor = 0
  private falling: NoteRow[] = []
  private stopped = false
  /** notes programmées par ce lecteur, avec l'heure audio où elles ont fini de sonner */
  private voices: { voice: Voice; end: number }[] = []

  constructor(
    private synth: PianoSynth,
    private piece: PieceData,
    private onEnd: () => void
  ) {}

  /** `leadIn` : délai avant la première note (le temps que les notes qui tombent arrivent) */
  begin(leadIn = 0.15) {
    this.start = this.synth.now + leadIn
    this.tick()
    this.timer = window.setInterval(() => this.tick(), TICK_MS)
  }

  stop() {
    if (this.stopped) return
    this.stopped = true
    window.clearInterval(this.timer)
    // seulement les notes du morceau : celles que le visiteur tient continuent
    const now = this.synth.now
    this.voices.filter((x) => x.end > now).forEach((x) => x.voice.cut())
    this.voices = []
    this.down = []
  }

  /** position dans le morceau, en secondes */
  get position() {
    return Math.max(0, this.clock)
  }

  /** comme position, mais négative pendant le délai de départ (pour l'animation) */
  private get clock() {
    return this.synth.now - this.start
  }

  get duration() {
    return this.piece.duration
  }

  get playing() {
    return !this.stopped
  }

  private tick() {
    if (this.stopped) return
    const until = this.position + LOOKAHEAD
    const notes = this.piece.notes
    const now = this.synth.now
    this.voices = this.voices.filter((x) => x.end > now)
    while (this.scheduled < notes.length && notes[this.scheduled][0] < until) {
      const [t, , s, midi, v] = notes[this.scheduled]
      this.voices.push({ voice: this.synth.play(midi, v, this.start + t, s), end: this.start + t + s + 0.7 })
      this.scheduled++
    }
    if (this.position > this.piece.duration + 0.4) {
      this.stop()
      this.onEnd()
    }
  }

  /** touches enfoncées à l'instant présent (pour l'animation) */
  downKeys(into: Set<number>) {
    into.clear()
    if (this.stopped) return into
    const now = this.clock
    const notes = this.piece.notes
    while (this.visualCursor < notes.length && notes[this.visualCursor][0] <= now) {
      this.down.push(notes[this.visualCursor])
      this.visualCursor++
    }
    this.down = this.down.filter((n) => n[0] + n[1] > now)
    this.down.forEach((n) => into.add(n[3]))
    return into
  }

  /** notes qui tombent : celles qui arrivent dans les `lookahead` secondes, et celles qui sonnent encore */
  fallingNotes(lookahead: number, out: FallingNote[]) {
    out.length = 0
    if (this.stopped) return out
    const now = this.clock
    const notes = this.piece.notes
    while (this.fallCursor < notes.length && notes[this.fallCursor][0] < now + lookahead) {
      this.falling.push(notes[this.fallCursor])
      this.fallCursor++
    }
    this.falling = this.falling.filter((n) => n[0] + n[1] > now)
    this.falling.forEach((n) => out.push([n[0] - now, n[1], n[3]]))
    return out
  }
}
