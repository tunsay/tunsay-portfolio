/**
 * Son de piano synthétisé avec Web Audio, sans échantillons : une forme d'onde aux
 * harmoniques d'une corde frappée, deux « cordes » très légèrement désaccordées, un filtre
 * qui s'assombrit pendant que la note s'éteint (les aigus partent en premier), une
 * décroissance plus longue dans les graves et une réverbération légère.
 */

export interface Voice {
  /** relâche la touche (l'étouffoir retombe) */
  release: (at?: number) => void
  /** coupe la note tout de suite avec un fondu très court (arrêt d'un morceau) ; pas encore commencée, elle ne sonnera pas */
  cut: () => void
}

const PARTIALS = 40
/** voix simultanées au maximum : au-delà, la plus ancienne est relâchée */
const MAX_VOICES = 64

function strikeWave(ctx: AudioContext) {
  // corde frappée vers le 1/8 de sa longueur : harmoniques en 1/n, avec un creux autour de la 8ᵉ
  const real = new Float32Array(PARTIALS + 1)
  const imag = new Float32Array(PARTIALS + 1)
  for (let n = 1; n <= PARTIALS; n++) {
    imag[n] = (Math.abs(Math.sin((n * Math.PI) / 8)) + 0.04) / Math.pow(n, 1.15)
  }
  return ctx.createPeriodicWave(real, imag)
}

function roomImpulse(ctx: AudioContext, seconds = 2.2, decay = 0.55) {
  const length = Math.round(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate
      data[i] = (Math.random() * 2 - 1) * Math.exp(-t / decay) * (t < 0.012 ? t / 0.012 : 1)
    }
  }
  return buffer
}

export class PianoSynth {
  readonly ctx: AudioContext
  private input: GainNode
  private wave: PeriodicWave
  private voices: Voice[] = []

  constructor() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new Ctx()
    this.wave = strikeWave(this.ctx)

    const compressor = this.ctx.createDynamicsCompressor()
    compressor.threshold.value = -16
    compressor.ratio.value = 3
    const master = this.ctx.createGain()
    master.gain.value = 0.9
    compressor.connect(master).connect(this.ctx.destination)

    this.input = this.ctx.createGain()
    this.input.connect(compressor)
    const reverb = this.ctx.createConvolver()
    reverb.buffer = roomImpulse(this.ctx)
    const wet = this.ctx.createGain()
    wet.gain.value = 0.2
    this.input.connect(reverb).connect(wet).connect(compressor)
  }

  /** à appeler dans le geste de l'utilisateur (clic, appui) : le navigateur l'exige */
  resume() {
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  get now() {
    return this.ctx.currentTime
  }

  /**
   * Joue une note à l'instant audio `when`. Avec `duration`, elle est relâchée toute seule
   * (lecture d'un morceau) ; sinon elle tient jusqu'à `release()` (touche tenue).
   */
  play(midi: number, velocity = 0.7, when = this.ctx.currentTime, duration?: number): Voice {
    const ctx = this.ctx
    const t = Math.max(when, ctx.currentTime)
    const v = Math.min(1, Math.max(0.05, velocity))
    const freq = 440 * Math.pow(2, (midi - 69) / 12)
    // extinction naturelle : longue dans les graves (~2,6 s au do 2), courte dans les aigus
    const tau = 1.05 * Math.pow(2, (60 - midi) / 28) + 0.2

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.Q.value = 0.4
    filter.frequency.setValueAtTime(Math.min(18000, freq * (2.5 + 10 * v)), t)
    filter.frequency.setTargetAtTime(Math.max(220, freq * 1.8), t + 0.02, tau * 0.55)

    const gain = ctx.createGain()
    const peak = 0.05 + 0.2 * v * v
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak, t + 0.005)
    gain.gain.setTargetAtTime(peak * 0.45, t + 0.005, 0.09)
    gain.gain.setTargetAtTime(0, t + 0.12, tau)

    const strings = [0, 2.5].map((detune) => {
      const osc = ctx.createOscillator()
      osc.setPeriodicWave(this.wave)
      osc.frequency.value = freq
      osc.detune.value = detune
      osc.connect(filter)
      osc.start(t)
      return osc
    })
    filter.connect(gain).connect(this.input)

    let natural = t + 0.12 + tau * 7
    const stop = (at: number) => {
      strings.forEach((osc) => {
        try {
          osc.stop(at)
        } catch {
          /* déjà arrêtée */
        }
      })
    }
    stop(natural)

    let released = false
    const release = (at = ctx.currentTime) => {
      if (released) return
      released = true
      const r = Math.max(at, t + 0.03)
      gain.gain.cancelScheduledValues(r)
      gain.gain.setTargetAtTime(0, r, 0.08)
      natural = Math.min(natural, r + 0.6)
      stop(natural)
    }
    const cut = () => {
      released = true
      const at = ctx.currentTime
      if (t > at + 0.005) {
        stop(at) // arrêtée avant son départ : elle ne sonnera pas
        return
      }
      gain.gain.cancelScheduledValues(at)
      gain.gain.setTargetAtTime(0, at, 0.015)
      natural = Math.min(natural, at + 0.12)
      stop(natural)
    }
    const voice: Voice = { release, cut }

    this.voices.push(voice)
    if (this.voices.length > MAX_VOICES) this.voices.shift()?.cut()
    strings[0].onended = () => {
      filter.disconnect()
      gain.disconnect()
      this.voices = this.voices.filter((x) => x !== voice)
    }
    if (duration !== undefined) release(t + duration)
    return voice
  }

  close() {
    void this.ctx.close()
  }
}
