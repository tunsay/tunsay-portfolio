/**
 * Les bruitages de l'énigme, synthétisés avec Web Audio (aucun fichier son) : pas du loup,
 * bêlements, caisse heurtée, ballon qui gonfle puis éclate, hurlement et fanfare de victoire,
 * et l'ambiance de la ferme (vent dans l'herbe, oiseaux). Chaque bruitage est un petit graphe
 * éphémère, détruit tout seul une fois joué.
 */

export interface BleatOptions {
  /** hauteur (1 : un mouton moyen ; chaque mouton a la sienne) */
  pitch?: number
  /** durée du « bêêê » (s) */
  length?: number
  /** de -1 (à gauche) à 1 (à droite) */
  pan?: number
  /** volume relatif */
  volume?: number
  delay?: number
}

export class FarmSfx {
  readonly ctx: AudioContext
  private out: GainNode
  private noise: AudioBuffer
  private muted = false
  /** hors du bloc : plus un son, ni même la fin d'un son en cours */
  private hushed = false
  private ambience: { kind: 'meadow' | 'night'; stop: (now?: boolean) => void } | null = null

  constructor() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new Ctx()
    const compressor = this.ctx.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.ratio.value = 4
    this.out = this.ctx.createGain()
    this.out.gain.value = 0.6
    this.out.connect(compressor).connect(this.ctx.destination)

    const length = this.ctx.sampleRate
    this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  }

  /** à appeler dans le geste du visiteur (touche, clic) : le navigateur l'exige */
  resume() {
    if (!this.hushed && this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (!this.hushed) this.out.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.02)
  }

  /**
   * On quitte le bloc : silence immédiat (volume à zéro sur-le-champ, ambiance arrêtée, sons
   * programmés abandonnés avec le contexte audio mis en veille). `false` rouvre le son.
   */
  setHushed(hushed: boolean) {
    if (hushed === this.hushed || this.ctx.state === 'closed') return
    this.hushed = hushed
    const now = this.ctx.currentTime
    this.out.gain.cancelScheduledValues(now)
    if (hushed) {
      this.out.gain.setValueAtTime(0, now)
      this.ambience?.stop(true)
      this.ambience = null
      this.ctx.suspend().catch(() => {})
    } else {
      this.out.gain.setValueAtTime(this.muted ? 0 : 0.6, now)
      this.ctx.resume().catch(() => {})
    }
  }

  /** l'ambiance en cours (null : aucune) */
  get ambienceKind() {
    return this.ambience?.kind ?? null
  }

  close() {
    this.setAmbience(false)
    this.ctx.close().catch(() => {})
  }

  /**
   * L'ambiance du niveau, en continu tant que le jeu est à l'écran :
   * - meadow (jour, crépuscule) : un vent doux dans l'herbe (bruit filtré qui ondule) et des
   *   oiseaux qui pépient de temps en temps ;
   * - night : pas de vent, rien que des grillons, chacun avec son chant et sa place.
   */
  setAmbience(on: boolean, kind: 'meadow' | 'night' = 'meadow') {
    if (!on || (this.ambience && this.ambience.kind !== kind)) {
      this.ambience?.stop()
      this.ambience = null
      if (!on) return
    }
    if (this.ambience || this.hushed || this.ctx.state === 'closed') return
    const t = this.ctx.currentTime
    const bus = this.ctx.createGain()
    bus.gain.setValueAtTime(0, t)
    bus.gain.linearRampToValueAtTime(1, t + 1.5)
    bus.connect(this.out)
    const sources: AudioScheduledSourceNode[] = []
    const timers: number[] = []

    if (kind === 'meadow') {
      // vent : 4 s de bruit en boucle, passe-bas dont la fréquence et le volume ondulent
      const length = this.ctx.sampleRate * 4
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
      const data = buffer.getChannelData(0)
      let brown = 0
      for (let i = 0; i < length; i++) {
        brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02
        data[i] = brown * 3.5
      }
      const wind = this.ctx.createBufferSource()
      wind.buffer = buffer
      wind.loop = true
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 520
      const level = this.ctx.createGain()
      level.gain.value = 0.18
      const gust = this.ctx.createOscillator()
      gust.frequency.value = 0.09
      const gustDepth = this.ctx.createGain()
      gustDepth.gain.value = 260
      gust.connect(gustDepth).connect(lp.frequency)
      const swell = this.ctx.createOscillator()
      swell.frequency.value = 0.13
      const swellDepth = this.ctx.createGain()
      swellDepth.gain.value = 0.07
      swell.connect(swellDepth).connect(level.gain)
      wind.connect(lp).connect(level).connect(bus)
      ;[wind, gust, swell].forEach((n) => {
        n.start(t)
        sources.push(n)
      })

      // oiseaux : une petite phrase de 2 à 5 pépiements, toutes les 2 à 7 s
      const sing = () => {
        const at = this.ctx.currentTime + 0.05
        const pan = this.ctx.createStereoPanner()
        pan.pan.value = Math.random() * 1.6 - 0.8
        pan.connect(bus)
        const base = 2600 + Math.random() * 1400
        const notes = 2 + Math.floor(Math.random() * 4)
        for (let i = 0; i < notes; i++) {
          const n = at + i * (0.09 + Math.random() * 0.05)
          const f = base * (0.85 + Math.random() * 0.4)
          this.osc('sine', n, 0.07, this.gain(n, 0.05, 0.005, 0.07, pan), f, f * (Math.random() < 0.5 ? 1.35 : 0.75))
        }
        timers[0] = window.setTimeout(sing, 2000 + Math.random() * 5000)
      }
      timers[0] = window.setTimeout(sing, 1200)
    } else {
      // grillons : des « cri-cri-cri » (trains de 3 à 4 impulsions très aiguës), chacun à son
      // rythme, sa hauteur et sa place ; ils ne chantent pas tous en même temps
      ;[
        [4300, -0.7, 0.9],
        [4650, 0.5, 1.15],
        [3950, 0.1, 1.4],
        [4900, 0.85, 0.75],
      ].forEach(([freq, side, pace], i) => {
        const pan = this.ctx.createStereoPanner()
        pan.pan.value = side
        pan.connect(bus)
        const chirp = () => {
          const at = this.ctx.currentTime + 0.03
          const pulses = 3 + Math.floor(Math.random() * 2)
          for (let k = 0; k < pulses; k++) {
            const p = at + k * 0.045
            this.osc('sine', p, 0.025, this.gain(p, 0.035, 0.004, 0.025, pan), freq)
          }
          // de temps en temps, un silence plus long
          timers[i] = window.setTimeout(chirp, pace * (Math.random() < 0.15 ? 2600 : 520 + Math.random() * 260))
        }
        timers[i] = window.setTimeout(chirp, 300 + i * 370)
      })
    }

    this.ambience = {
      kind,
      // fondu court quand le jeu passe hors de l'écran, coupure nette quand on quitte le bloc
      stop: (cut = false) => {
        timers.forEach((id) => window.clearTimeout(id))
        const now = this.ctx.currentTime
        bus.gain.cancelScheduledValues(now)
        if (cut) bus.gain.setValueAtTime(0, now)
        else bus.gain.setTargetAtTime(0, now, 0.2)
        sources.forEach((n) => n.stop(cut ? now : now + 1))
      },
    }
  }

  private get live() {
    // encore « suspended » pendant le tout premier geste : le son partira dès la reprise
    return !this.muted && !this.hushed && this.ctx.state !== 'closed'
  }

  private gain(at: number, peak: number, attack: number, decay: number, dest: AudioNode = this.out) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
    g.connect(dest)
    return g
  }

  private osc(type: OscillatorType, at: number, dur: number, dest: AudioNode, f0: number, f1?: number) {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f0, at)
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, at + dur)
    o.connect(dest)
    o.start(at)
    o.stop(at + dur + 0.05)
    return o
  }

  private burst(at: number, dur: number, dest: AudioNode, filter: BiquadFilterType, freq: number, q = 0.8) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const f = this.ctx.createBiquadFilter()
    f.type = filter
    f.frequency.value = freq
    f.Q.value = q
    src.connect(f).connect(dest)
    src.start(at, Math.random() * 0.5)
    src.stop(at + dur + 0.05)
  }

  /** un pas feutré dans l'herbe */
  step() {
    if (!this.live) return
    const t = this.ctx.currentTime
    const pitch = 0.9 + Math.random() * 0.25
    this.osc('sine', t, 0.07, this.gain(t, 0.32, 0.004, 0.07), 300 * pitch, 140 * pitch)
    this.burst(t, 0.04, this.gain(t, 0.12, 0.002, 0.04), 'highpass', 2600)
  }

  /** le loup donne un coup d'épaule */
  push() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.osc('sine', t, 0.14, this.gain(t, 0.6, 0.005, 0.14), 170, 70)
    this.burst(t, 0.08, this.gain(t, 0.25, 0.003, 0.08), 'lowpass', 900)
  }

  /**
   * « Bêêêê » : une dent de scie qui chevrote (vibrato rapide et tremolo, comme une vraie
   * voix de mouton), filtrée sur deux formants de voyelle « è », avec une attaque nasale.
   */
  bleat({ pitch = 1, length = 0.5, pan = 0, volume = 1, delay = 0 }: BleatOptions = {}) {
    if (!this.live) return
    const t = this.ctx.currentTime + delay
    const dur = length
    const panner = this.ctx.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, pan))
    panner.connect(this.out)
    const voice = this.ctx.createGain()
    voice.gain.setValueAtTime(0, t)
    voice.gain.linearRampToValueAtTime(0.34 * volume, t + 0.04)
    voice.gain.setValueAtTime(0.3 * volume, t + dur * 0.7)
    voice.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    voice.connect(panner)
    // tremolo : la voix qui tremble
    const trem = this.ctx.createOscillator()
    trem.frequency.value = 11 + Math.random() * 4
    const tremDepth = this.ctx.createGain()
    tremDepth.gain.value = 0.12 * volume
    trem.connect(tremDepth).connect(voice.gain)

    const mix = this.ctx.createGain()
    ;[
      [720, 3, 1],
      [1750, 4, 0.55],
    ].forEach(([f, q, g]) => {
      const formant = this.ctx.createBiquadFilter()
      formant.type = 'bandpass'
      formant.frequency.value = f * pitch
      formant.Q.value = q
      const level = this.ctx.createGain()
      level.gain.value = g * 1.6
      mix.connect(formant).connect(level).connect(voice)
    })
    const f0 = 300 * pitch
    const o = this.ctx.createOscillator()
    o.type = 'sawtooth'
    // « b » : la voix part un peu bas, monte, tient, puis retombe en fin de bêlement
    o.frequency.setValueAtTime(f0 * 0.82, t)
    o.frequency.linearRampToValueAtTime(f0, t + 0.06)
    o.frequency.setValueAtTime(f0, t + dur * 0.65)
    o.frequency.linearRampToValueAtTime(f0 * 0.88, t + dur)
    const vib = this.ctx.createOscillator()
    vib.frequency.value = 15 + Math.random() * 5
    const vibDepth = this.ctx.createGain()
    vibDepth.gain.value = f0 * 0.05
    vib.connect(vibDepth).connect(o.frequency)
    o.connect(mix)
    ;[o, vib, trem].forEach((n) => {
      n.start(t)
      n.stop(t + dur + 0.05)
    })
  }

  /** le loup se cogne (caisse, bord ou mouton coincé) */
  bump() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.osc('sine', t, 0.16, this.gain(t, 0.7, 0.004, 0.16), 110, 50)
    this.burst(t, 0.06, this.gain(t, 0.3, 0.002, 0.06), 'lowpass', 500)
  }

  /** un ballon qu'on gonfle : un couinement qui monte, de plus en plus tendu */
  inflate(dur: number, delay = 0) {
    if (!this.live) return
    const t = this.ctx.currentTime + delay
    const g = this.gain(t, 0.16, dur * 0.8, dur * 0.25)
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.setValueAtTime(900, t)
    f.frequency.exponentialRampToValueAtTime(2600, t + dur)
    f.Q.value = 3
    f.connect(g)
    const o = this.osc('square', t, dur, f, 180, 520)
    const lfo = this.ctx.createOscillator()
    lfo.frequency.value = 24
    const depth = this.ctx.createGain()
    depth.gain.value = 30
    lfo.connect(depth).connect(o.frequency)
    lfo.start(t)
    lfo.stop(t + dur + 0.05)
  }

  /** pop ! claquement de bruit et petit coup sourd */
  pop(delay = 0) {
    if (!this.live) return
    const t = this.ctx.currentTime + delay
    this.burst(t, 0.2, this.gain(t, 1, 0.002, 0.18), 'bandpass', 1500 + Math.random() * 600, 0.6)
    this.osc('sine', t, 0.2, this.gain(t, 0.7, 0.002, 0.2), 190, 45)
    this.osc('triangle', t, 0.08, this.gain(t, 0.2, 0.002, 0.08), 2400, 1200)
  }

  /** un coup sur du bois : clic discret du passage secret, barrière qui claque */
  wood(volume = 1) {
    if (!this.live) return
    const t = this.ctx.currentTime
    const f = 380 + Math.random() * 120
    this.osc('sine', t, 0.08, this.gain(t, 0.55 * volume, 0.002, 0.08), f, f * 0.6)
    this.burst(t, 0.04, this.gain(t, 0.3 * volume, 0.002, 0.04), 'bandpass', 1400, 2)
  }

  /**
   * « Meuuuuh » : une voix grave (dent de scie) qui monte puis retombe longuement, filtrée sur
   * les formants d'un « ou », avec un léger vibrato. `voice` : plus ou moins grave selon la vache.
   */
  moo(voice = 1) {
    if (!this.live) return
    const t = this.ctx.currentTime
    const dur = 1.3
    const f0 = 118 / voice
    const v = this.ctx.createGain()
    v.gain.setValueAtTime(0, t)
    v.gain.linearRampToValueAtTime(0.5, t + 0.12)
    v.gain.setValueAtTime(0.45, t + dur * 0.7)
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    v.connect(this.out)
    const mix = this.ctx.createGain()
    ;[
      [320, 4, 1],
      [780, 5, 0.45],
      [2400, 6, 0.08],
    ].forEach(([f, q, g]) => {
      const formant = this.ctx.createBiquadFilter()
      formant.type = 'bandpass'
      formant.frequency.setValueAtTime(f * 0.8, t)
      // la bouche s'ouvre : « mmm » → « euuuh »
      formant.frequency.linearRampToValueAtTime(f, t + 0.3)
      formant.Q.value = q
      const level = this.ctx.createGain()
      level.gain.value = g * 2.2
      mix.connect(formant).connect(level).connect(v)
    })
    const o = this.ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(f0 * 0.85, t)
    o.frequency.linearRampToValueAtTime(f0 * 1.12, t + 0.35)
    o.frequency.linearRampToValueAtTime(f0 * 1.05, t + dur * 0.7)
    o.frequency.linearRampToValueAtTime(f0 * 0.78, t + dur)
    const vib = this.ctx.createOscillator()
    vib.frequency.value = 5
    const depth = this.ctx.createGain()
    depth.gain.value = f0 * 0.025
    vib.connect(depth).connect(o.frequency)
    o.connect(mix)
    ;[o, vib].forEach((n) => {
      n.start(t)
      n.stop(t + dur + 0.05)
    })
  }

  // ── le gros mouton de la crypte ──

  /** un pas lourd qui fait trembler le sol */
  stomp() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.osc('sine', t, 0.22, this.gain(t, 0.75, 0.004, 0.22), 75, 38)
    this.burst(t, 0.08, this.gain(t, 0.25, 0.003, 0.08), 'lowpass', 300)
  }

  /** il souffle par les naseaux, furieux */
  snort() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.burst(t, 0.45, this.gain(t, 0.55, 0.05, 0.4), 'bandpass', 700, 0.7)
    this.osc('sawtooth', t, 0.35, this.gain(t, 0.08, 0.05, 0.3), 95, 70)
  }

  /** le sabot qui gratte le sol avant de charger */
  scrape() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.burst(t, 0.18, this.gain(t, 0.35, 0.01, 0.17), 'highpass', 1800, 0.5)
  }

  /** le bras qui tourne en moulinet : un « vouf » qui fend l'air */
  swoosh() {
    if (!this.live) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = 2
    f.frequency.setValueAtTime(400, t)
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.18)
    f.frequency.exponentialRampToValueAtTime(600, t + 0.35)
    src.connect(f).connect(this.gain(t, 0.45, 0.12, 0.25))
    src.start(t)
    src.stop(t + 0.45)
  }

  /** le coup de poing : « BAFF » */
  bonk() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.osc('square', t, 0.12, this.gain(t, 0.35, 0.002, 0.12), 380, 900)
    this.osc('sine', t, 0.3, this.gain(t, 0.8, 0.002, 0.3), 160, 55)
    this.burst(t, 0.1, this.gain(t, 0.4, 0.002, 0.1), 'bandpass', 1200, 1)
  }

  /** le loup s'envole : sifflet à coulisse qui monte, puis petit « ting » d'étoile tout là-haut */
  whistle(dur = 1.2) {
    if (!this.live) return
    const t = this.ctx.currentTime
    const o = this.osc('sine', t, dur, this.gain(t, 0.25, 0.05, dur), 500, 2200)
    const vib = this.ctx.createOscillator()
    vib.frequency.value = 9
    const depth = this.ctx.createGain()
    depth.gain.value = 18
    vib.connect(depth).connect(o.frequency)
    vib.start(t)
    vib.stop(t + dur + 0.05)
    const at = t + dur
    ;[2637, 3520].forEach((f, i) => this.osc('sine', at + i * 0.08, 0.4, this.gain(at + i * 0.08, 0.18, 0.002, 0.4), f))
  }

  /** chute depuis le ciel : sifflet qui descend */
  fall(dur = 1) {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.osc('sine', t, dur, this.gain(t, 0.2, 0.05, dur), 1800, 300)
  }

  /** l'OVNI : le « ouiii-ouuu » chevrotant d'un thérémine de film de science-fiction */
  ufo() {
    if (!this.live) return
    const t = this.ctx.currentTime
    const dur = 2.2
    const o = this.ctx.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(520, t)
    o.frequency.exponentialRampToValueAtTime(1150, t + 0.5)
    o.frequency.exponentialRampToValueAtTime(640, t + 1.1)
    o.frequency.exponentialRampToValueAtTime(980, t + 1.6)
    o.frequency.exponentialRampToValueAtTime(420, t + dur)
    const vib = this.ctx.createOscillator()
    vib.frequency.value = 7
    const depth = this.ctx.createGain()
    depth.gain.value = 45
    vib.connect(depth).connect(o.frequency)
    o.connect(this.gain(t, 0.22, 0.15, dur))
    ;[o, vib].forEach((n) => {
      n.start(t)
      n.stop(t + dur + 0.2)
    })
  }

  /** le rayon tracteur : un bourdonnement qui monte, avec un frémissement */
  beam(dur = 1) {
    if (!this.live) return
    const t = this.ctx.currentTime
    const lp = this.ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(400, t)
    lp.frequency.exponentialRampToValueAtTime(2400, t + dur)
    lp.connect(this.gain(t, 0.2, 0.1, dur))
    const o = this.osc('sawtooth', t, dur, lp, 90, 240)
    const trem = this.ctx.createOscillator()
    trem.frequency.value = 14
    const depth = this.ctx.createGain()
    depth.gain.value = 25
    trem.connect(depth).connect(o.frequency)
    trem.start(t)
    trem.stop(t + dur + 0.05)
    this.osc('sine', t, dur, this.gain(t, 0.08, 0.2, dur), 1600, 3200)
  }

  // ── passage secret ──

  /** clic sur la lucarne : un tintement, plus aigu à chaque fois (n = 1, 2, 3) */
  chime(n: number) {
    if (!this.live) return
    const t = this.ctx.currentTime
    const f = [880, 1108.7, 1318.5][Math.min(2, Math.max(0, n - 1))]
    this.osc('sine', t, 0.6, this.gain(t, 0.32, 0.004, 0.6), f)
    this.osc('sine', t, 0.4, this.gain(t, 0.1, 0.004, 0.4), f * 2.76)
  }

  /** toc toc sur la porte de la grange */
  knock() {
    if (!this.live) return
    ;[0, 0.14].forEach((d) => {
      const t = this.ctx.currentTime + d
      this.osc('sine', t, 0.09, this.gain(t, 0.7, 0.002, 0.09), 220, 120)
      this.burst(t, 0.05, this.gain(t, 0.35, 0.002, 0.05), 'bandpass', 900, 1.2)
    })
  }

  /** mauvaise combinaison : « bzzz » qui descend */
  wrong() {
    if (!this.live) return
    const t = this.ctx.currentTime
    const lp = this.ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1200
    lp.connect(this.gain(t, 0.22, 0.01, 0.35))
    this.osc('square', t, 0.35, lp, 220, 110)
  }

  /** la barrière se déverrouille : petit arpège magique */
  unlock() {
    if (!this.live) return
    ;[659.25, 830.6, 987.8, 1318.5].forEach((f, i) => {
      const t = this.ctx.currentTime + i * 0.07
      this.osc('triangle', t, 0.35, this.gain(t, 0.22, 0.004, 0.35), f)
    })
  }

  /** la barrière pivote sur ses gonds : grincement */
  creak() {
    if (!this.live) return
    const t = this.ctx.currentTime
    const bp = this.ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 900
    bp.Q.value = 6
    bp.connect(this.gain(t, 0.2, 0.08, 0.7))
    const o = this.osc('sawtooth', t, 0.75, bp, 140, 95)
    const lfo = this.ctx.createOscillator()
    lfo.frequency.value = 23
    const depth = this.ctx.createGain()
    depth.gain.value = 18
    lfo.connect(depth).connect(o.frequency)
    lfo.start(t)
    lfo.stop(t + 0.8)
  }

  /** passage au niveau suivant : souffle qui monte */
  whoosh() {
    if (!this.live) return
    const t = this.ctx.currentTime
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const f = this.ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = 1.2
    f.frequency.setValueAtTime(300, t)
    f.frequency.exponentialRampToValueAtTime(3000, t + 0.5)
    src.connect(f).connect(this.gain(t, 0.5, 0.25, 0.35))
    src.start(t)
    src.stop(t + 0.7)
  }

  /** retour en arrière : petit glissando descendant */
  undo() {
    if (!this.live) return
    const t = this.ctx.currentTime
    this.osc('triangle', t, 0.14, this.gain(t, 0.22, 0.005, 0.14), 820, 360)
  }

  /** victoire : le loup hurle à la lune, puis une petite fanfare */
  win(delay = 0) {
    if (!this.live) return
    const t = this.ctx.currentTime + delay
    // hurlement
    const howl = this.gain(t, 0.28, 0.25, 1.5)
    const lp = this.ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1400
    lp.connect(howl)
    const o = this.ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(320, t)
    o.frequency.exponentialRampToValueAtTime(560, t + 0.35)
    o.frequency.setValueAtTime(560, t + 0.9)
    o.frequency.exponentialRampToValueAtTime(330, t + 1.7)
    const lfo = this.ctx.createOscillator()
    lfo.frequency.value = 5.5
    const depth = this.ctx.createGain()
    depth.gain.value = 12
    lfo.connect(depth).connect(o.frequency)
    o.connect(lp)
    o.start(t)
    lfo.start(t)
    o.stop(t + 1.8)
    lfo.stop(t + 1.8)
    // fanfare : do mi sol do mi, puis l'accord
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]
    notes.forEach((f, i) => {
      const at = t + 1.5 + i * 0.1
      this.osc('triangle', at, 0.25, this.gain(at, 0.3, 0.005, 0.25), f)
    })
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f) => {
      const at = t + 2.05
      this.osc('triangle', at, 0.9, this.gain(at, 0.18, 0.01, 0.9), f)
      this.osc('sine', at, 0.9, this.gain(at, 0.08, 0.01, 0.9), f * 2)
    })
  }
}
