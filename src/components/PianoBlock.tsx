import { useCallback, useEffect, useRef, useState, CSSProperties, FocusEvent, KeyboardEvent } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faPlay, faStop } from '@fortawesome/free-solid-svg-icons'
import { PIECES } from '../data/piano/pieces'
import { FALL_LOOKAHEAD, KEYBOARD_NOTES } from './piano/keys'
import { PianoSynth, Voice } from './piano/synth'
import { PiecePlayer } from './piano/player'
import type { PianoScene } from './piano/scene'
import { useScreenFocus } from './useScreenFocus'
import './PianoBlock.scss'

/**
 * Partie loisirs : un piano à queue en 3D. On lance un morceau que je sais jouer (les
 * touches s'enfoncent en rythme), ou l'on joue soi-même à la souris, au doigt ou au clavier.
 * three.js n'est chargé qu'à l'approche du bloc (voir piano/scene).
 */
function PianoBlock() {
  const stageRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<PianoScene | null>(null)
  const synthRef = useRef<PianoSynth | null>(null)
  const playerRef = useRef<PiecePlayer | null>(null)
  const loadToken = useRef(0)
  // notes tenues par le visiteur : « p:<note> » au pointeur, « k:<touche> » au clavier
  const held = useRef(new Map<string, { midi: number; voice: Voice }>())
  const [status, setStatus] = useState<'loading' | 'ready' | 'no-3d'>('loading')
  const [playing, setPlaying] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)

  /** le son se crée au premier geste du visiteur : le navigateur l'exige */
  const synth = useCallback(() => {
    if (!synthRef.current) synthRef.current = new PianoSynth()
    synthRef.current.resume()
    return synthRef.current
  }, [])

  const noteOn = useCallback(
    (id: string, midi: number) => {
      if (held.current.has(id)) return
      const voice = synth().play(midi, 0.72)
      held.current.set(id, { midi, voice })
      sceneRef.current?.press(midi)
    },
    [synth]
  )

  /** touches du morceau en cours sur le piano 3D (aussi quand la scène arrive après le lancement) */
  const attachPlayer = useCallback((player: PiecePlayer) => {
    sceneRef.current?.setFrameHook((down, falling, lookahead) => {
      player.downKeys(down)
      if (lookahead > 0) player.fallingNotes(lookahead, falling)
      return player.playing
    })
  }, [])

  const noteOff = useCallback((id: string) => {
    const note = held.current.get(id)
    if (!note) return
    held.current.delete(id)
    note.voice.release()
    sceneRef.current?.release(note.midi)
  }, [])

  // la scène 3D ne se charge qu'à l'approche du bloc, et ne dessine que s'il est à l'écran
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let cancelled = false
    let scene: PianoScene | null = null
    const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1]
    const visibility = new IntersectionObserver((entries) => scene?.setVisible(last(entries).isIntersecting))
    const loader = new IntersectionObserver(
      (entries) => {
        if (!last(entries).isIntersecting) return
        loader.disconnect()
        import('./piano/scene')
          .then(({ PianoScene: Scene, supportsWebGL }) => {
            if (cancelled) return
            if (!supportsWebGL()) {
              setStatus('no-3d')
              return
            }
            const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
            scene = new Scene(stage, {
              accent: accent || '#2dd4bf',
              onKey: (midi, down) => (down ? noteOn(`p:${midi}`, midi) : noteOff(`p:${midi}`)),
            })
            sceneRef.current = scene
            visibility.observe(stage)
            if (playerRef.current?.playing) attachPlayer(playerRef.current)
            setStatus('ready')
          })
          .catch(() => setStatus('no-3d'))
      },
      { rootMargin: '600px 0px' }
    )
    loader.observe(stage)
    return () => {
      cancelled = true
      loader.disconnect()
      visibility.disconnect()
      scene?.dispose()
      sceneRef.current = null
    }
  }, [noteOn, noteOff, attachPlayer])

  // en quittant la page loisirs : plus de son
  useEffect(
    () => () => {
      loadToken.current++
      playerRef.current?.stop()
      synthRef.current?.close()
    },
    []
  )

  const stopPiece = useCallback(() => {
    loadToken.current++
    playerRef.current?.stop()
    playerRef.current = null
    sceneRef.current?.setFrameHook(null)
    setPlaying(null)
    setProgress(0)
  }, [])

  // à l'écran, le piano écoute le clavier sans qu'il faille cliquer dessus ; quand on le
  // quitte, il se tait : morceau arrêté, notes tenues relâchées (onBlur)
  useScreenFocus(stageRef, stopPiece)

  const playPiece = async (id: string) => {
    const piece = PIECES.find((p) => p.id === id)
    if (!piece?.load) return
    if (playing === id) {
      stopPiece()
      return
    }
    stopPiece()
    const s = synth() // pendant le clic
    const token = loadToken.current
    setPlaying(id)
    let data
    try {
      data = await piece.load()
    } catch {
      if (token === loadToken.current) setPlaying(null)
      return
    }
    if (token !== loadToken.current) return // un autre morceau a été lancé entre-temps (ou le bloc a disparu)
    const player = new PiecePlayer(s, data, () => {
      if (playerRef.current !== player) return
      playerRef.current = null
      setPlaying(null)
      setProgress(0)
    })
    playerRef.current = player
    // avec les notes qui tombent, on attend que les premières arrivent sur le clavier
    player.begin(sceneRef.current?.fallingNotesOnScreen ? FALL_LOOKAHEAD : 0.15)
    attachPlayer(player)
  }

  // barre de progression du morceau en cours
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      const player = playerRef.current
      if (player) setProgress(Math.min(1, player.position / player.duration))
    }, 250)
    return () => window.clearInterval(timer)
  }, [playing])

  // écouté sur tout le bloc : le clavier joue encore après un clic sur un bouton de morceau
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const midi = KEYBOARD_NOTES[e.code]
    if (midi === undefined || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (!e.repeat) noteOn(`k:${e.code}`, midi)
  }

  const onKeyUp = (e: KeyboardEvent<HTMLElement>) => {
    if (KEYBOARD_NOTES[e.code] !== undefined) noteOff(`k:${e.code}`)
  }

  /** au doigt, le son n'est autorisé qu'au relevé du doigt, pas à l'appui : on le débloque ici */
  const unlockAudio = () => synthRef.current?.resume()

  // le bloc perd le focus : on relâche les touches du clavier encore tenues
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return // du piano à un bouton de morceau
    Array.from(held.current.keys())
      .filter((id) => id.startsWith('k:'))
      .forEach(noteOff)
  }

  return (
    <section
      className="piano"
      id="piano"
      aria-labelledby="piano-title"
      onPointerUp={unlockAudio}
      onTouchEnd={unlockAudio}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={onBlur}
    >
      <div className="piano__intro">
        <p className="piano__kicker">
          <span className="tilt-square" aria-hidden="true" />
          Au piano
        </p>
        <h2 id="piano-title" className="piano__title">
          Ce que je sais jouer
        </h2>
        <p className="piano__hint">
          Lance un morceau, ou joue toi-même : à la souris, au doigt, ou avec la rangée du milieu de ton
          clavier (Q S D F… en AZERTY).
        </p>
      </div>

      <div
        ref={stageRef}
        className="piano__stage"
        tabIndex={0}
        role="application"
        aria-label="Piano : clique sur les touches, ou joue avec la rangée du milieu du clavier"
      >
        {status === 'loading' && <p className="piano__status">Accordage du piano…</p>}
        {status === 'no-3d' && (
          <p className="piano__status">Ton navigateur n’affiche pas la 3D : les morceaux restent écoutables.</p>
        )}
      </div>

      <ul className="piano__pieces">
        {PIECES.map((p) => {
          const isOn = playing === p.id
          return (
            <li key={p.id}>
              <button
                type="button"
                className={`piano__piece${isOn ? ' is-playing' : ''}`}
                onClick={() => playPiece(p.id)}
                disabled={!p.load}
                aria-pressed={isOn}
              >
                <span className="piano__piece-icon" aria-hidden="true">
                  <FontAwesomeIcon icon={isOn ? faStop : faPlay} />
                </span>
                <span className="piano__piece-text">
                  <span className="piano__piece-title">{p.title}</span>
                  <span className="piano__piece-meta">
                    {p.composer}
                    {p.from ? ` · ${p.from}` : ''}
                  </span>
                </span>
                {isOn && <span className="piano__progress" style={{ '--p': progress } as CSSProperties} aria-hidden="true" />}
              </button>
              <p className="piano__credit">
                {p.creditUrl ? (
                  <a href={p.creditUrl} target="_blank" rel="noopener noreferrer">
                    {p.credit}
                  </a>
                ) : (
                  p.credit
                )}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default PianoBlock
