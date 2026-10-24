import { useCallback, useEffect, useRef, useState, KeyboardEvent } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
  faArrowDown,
  faArrowLeft,
  faArrowRight,
  faArrowUp,
  faPause,
  faRotateLeft,
  faRotateRight,
  faVolumeHigh,
  faVolumeXmark,
} from '@fortawesome/free-solid-svg-icons'
import { Dir, GameState, initialState, step } from './sheep/level'
import type { FarmSfx } from './sheep/sfx'
import type { SheepScene } from './sheep/scene'
import { dropFocus, takeFocus } from './useScreenFocus'
import './SheepBlock.scss'

/** touches physiques (event.code) : flèches, ou ZQSD en AZERTY (WASD en QWERTY) */
const KEY_DIRS: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
}

/** touche maintenue : un pas toutes les 120 ms au plus */
const REPEAT_GAP = 120
/** coups qu'on peut annuler, au plus */
const UNDO_DEPTH = 50
/** partie perdue : le temps de voir le dernier éclatement, puis le message, puis on recommence */
const OVER_AFTER = 1300
const RETRY_AFTER = 2600

/**
 * Pixels d'un autre bloc tolérés à l'écran : jusqu'à ENTER_SLACK, on est sur le bloc ; au-delà
 * de LEAVE_SLACK, on l'a quitté (l'écart évite de clignoter entre les deux à la limite).
 */
const ENTER_SLACK = 12
const LEAVE_SLACK = 32

/** touches qui font défiler la page : bloquées pendant la partie */
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'Space'])

/**
 * - menu : l'écran d'accueil du jeu, sur la ferme floutée. La page défile normalement.
 * - playing : la partie. Le clavier et la page sont au jeu ; Échap ouvre la pause.
 * - paused : continuer, ou quitter (retour au menu).
 * - over : il reste un mouton seul, impossible de finir : on recommence tout seul.
 * - won : bergerie vide.
 */
type Phase = 'menu' | 'playing' | 'paused' | 'over' | 'won'

/**
 * Partie loisirs : une énigme en 3D. On joue le loup, on pousse les moutons sur l'herbe ; deux
 * moutons qui se touchent éclatent comme des ballons. La logique est dans sheep/level, la 3D
 * (three.js, chargé à l'approche du bloc) dans sheep/scene, les bruitages dans sheep/sfx.
 * Comme le piano, le jeu n'existe que tant qu'on est sur le bloc : le quitter, c'est quitter la partie.
 */
function SheepBlock() {
  const sectionRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const pauseRef = useRef<HTMLButtonElement>(null)
  const sceneRef = useRef<SheepScene | null>(null)
  const sfxRef = useRef<FarmSfx | null>(null)
  const sfxModule = useRef<typeof import('./sheep/sfx') | null>(null)
  // l'état de référence est dans des refs : les touches s'enchaînent plus vite que les rendus
  const gameRef = useRef<GameState>(initialState())
  const phaseRef = useRef<Phase>('menu')
  const history = useRef<GameState[]>([])
  const timers = useRef<number[]>([])
  /** le bloc remplit l'écran : on est dessus */
  const onBlock = useRef(false)
  const lastStep = useRef(0)
  const [game, setGame] = useState(gameRef.current)
  const [phase, setPhaseState] = useState<Phase>('menu')
  const [canUndo, setCanUndo] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'no-3d'>('loading')
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(muted)

  const setPhase = (p: Phase) => {
    phaseRef.current = p
    setPhaseState(p)
  }

  /** les bruitages naissent au premier geste du visiteur : le navigateur l'exige */
  const sound = useCallback(() => {
    if (!sfxRef.current && sfxModule.current) {
      sfxRef.current = new sfxModule.current.FarmSfx()
      sfxRef.current.setMuted(mutedRef.current)
      // geste fait alors que le bloc n'occupe pas tout l'écran : muet jusqu'à ce qu'on y soit
      if (!onBlock.current) sfxRef.current.setHushed(true)
    }
    sfxRef.current?.resume()
    return sfxRef.current
  }, [])

  const commit = (next: GameState) => {
    gameRef.current = next
    setGame(next)
    setCanUndo(history.current.length > 0)
  }

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }

  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms))

  /** remet le plateau au départ (les moutons retombent du ciel) */
  const restart = useCallback(() => {
    clearTimers()
    history.current = []
    const fresh = initialState()
    commit(fresh)
    sceneRef.current?.restore(fresh)
  }, [])

  const start = () => {
    sound()
    restart()
    setPhase('playing')
    // le bloc bien calé à l'écran pendant la partie
    sectionRef.current?.scrollIntoView({ block: 'start' })
  }

  /** retour au menu : la partie est abandonnée */
  const quit = useCallback(() => {
    if (phaseRef.current === 'menu') return
    restart()
    setPhase('menu')
  }, [restart])
  const quitRef = useRef(quit)
  quitRef.current = quit

  const move = useCallback(
    (dir: Dir) => {
      if (phaseRef.current !== 'playing') return
      const current = gameRef.current
      sound()
      const { state, outcome } = step(current, dir)
      if (outcome.kind !== 'blocked') {
        history.current.push(current)
        if (history.current.length > UNDO_DEPTH) history.current.shift()
        commit(state)
      }
      sceneRef.current?.play(state, outcome)
      if (state.sheep.length === 0) setPhase('won')
      if (state.sheep.length === 1) {
        // un mouton seul ne pourra jamais éclater : partie perdue, on recommence tout seul
        setPhase('over')
        later(RETRY_AFTER, () => {
          restart()
          setPhase('playing')
        })
      }
    },
    [sound, restart]
  )

  const undo = useCallback(() => {
    if (phaseRef.current !== 'playing') return
    const previous = history.current.pop()
    if (!previous) return
    sound()?.undo()
    commit(previous)
    sceneRef.current?.restore(previous)
  }, [sound])

  const reset = () => {
    if (phaseRef.current !== 'playing' && phaseRef.current !== 'won') return
    sound()?.undo()
    restart()
    setPhase('playing')
  }

  const toggleSound = () => {
    const next = !muted
    mutedRef.current = next
    setMuted(next)
    sound()?.setMuted(next)
  }

  // la scène 3D se charge à l'approche du bloc et ne tourne que s'il est à l'écran
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    let cancelled = false
    let scene: SheepScene | null = null
    const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1]
    const visibility = new IntersectionObserver((entries) => scene?.setVisible(last(entries).isIntersecting))
    const loader = new IntersectionObserver(
      (entries) => {
        if (!last(entries).isIntersecting) return
        loader.disconnect()
        Promise.all([import('./sheep/scene'), import('./sheep/sfx')])
          .then(([{ SheepScene: Scene, supportsWebGL }, sfx]) => {
            if (cancelled) return
            sfxModule.current = sfx
            if (!supportsWebGL()) {
              setStatus('no-3d')
              return
            }
            scene = new Scene(stage, gameRef.current, { sound: () => sfxRef.current })
            sceneRef.current = scene
            visibility.observe(stage)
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
  }, [])

  // en quittant la partie loisirs : plus de son, plus de minuteries
  useEffect(
    () => () => {
      clearTimers()
      sfxRef.current?.close()
    },
    []
  )

  // Le jeu n'existe que sur son bloc. On y est quand aucun autre bloc ne dépasse à l'écran (le
  // pied de page ne compte pas) : il prend alors le clavier, sans clic. Au moindre défilement
  // vers un autre bloc : silence immédiat et partie remise à zéro (retour au menu). Mesuré à
  // chaque événement de défilement, donc dans la même image que le mouvement.
  useEffect(() => {
    const section = sectionRef.current
    const stage = stageRef.current
    if (!section || !stage) return
    const check = () => {
      const r = section.getBoundingClientRect()
      const vh = window.innerHeight
      const below = section.nextElementSibling ? Math.max(0, vh - r.bottom) : 0
      const others = Math.max(0, r.top) + below
      const covers = r.top < vh / 2 && r.bottom > vh / 2
      if (!onBlock.current && covers && others <= ENTER_SLACK) {
        onBlock.current = true
        sfxRef.current?.setHushed(false)
        takeFocus(stage)
      } else if (onBlock.current && (!covers || others > LEAVE_SLACK)) {
        onBlock.current = false
        sfxRef.current?.setHushed(true)
        dropFocus(stage)
        quitRef.current()
      }
    }
    const forget = () => delete stage.dataset.screenFocus
    stage.addEventListener('blur', forget)
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    check()
    return () => {
      stage.removeEventListener('blur', forget)
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [])

  // pendant la partie, la page ne défile plus : on ne sort du jeu que par le menu
  useEffect(() => {
    if (phase === 'menu') return
    const block = (e: Event) => e.preventDefault()
    const keys = (e: globalThis.KeyboardEvent) => {
      const onButton = e.target instanceof HTMLButtonElement
      if (SCROLL_KEYS.has(e.code) && !(onButton && e.code === 'Space')) e.preventDefault()
    }
    window.addEventListener('wheel', block, { passive: false })
    window.addEventListener('touchmove', block, { passive: false })
    window.addEventListener('keydown', keys)
    return () => {
      window.removeEventListener('wheel', block)
      window.removeEventListener('touchmove', block)
      window.removeEventListener('keydown', keys)
    }
  }, [phase])

  // le clavier va au plateau pendant la partie, au bouton « Continuer » en pause
  useEffect(() => {
    if (phase === 'playing') stageRef.current?.focus({ preventScroll: true })
    if (phase === 'paused') pauseRef.current?.focus({ preventScroll: true })
  }, [phase])

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const p = phaseRef.current
    if (e.altKey) return
    if (p === 'menu') {
      // Entrée sur le bloc : on joue (les flèches font toujours défiler la page)
      if (e.key === 'Enter' && e.target === stageRef.current) {
        e.preventDefault()
        start()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      if (p === 'playing') setPhase('paused')
      else if (p === 'paused') setPhase('playing')
      return
    }
    if (p !== 'playing') {
      // pendant un message (raté, gagné, pause) : les flèches ne font rien
      if (KEY_DIRS[e.code]) e.preventDefault()
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undo()
      return
    }
    if (e.ctrlKey || e.metaKey) return
    if (e.code === 'Backspace') {
      e.preventDefault()
      undo()
      return
    }
    if (e.code === 'KeyR') {
      reset()
      return
    }
    const dir = KEY_DIRS[e.code]
    if (!dir) return
    e.preventDefault()
    const now = performance.now()
    if (e.repeat && now - lastStep.current < REPEAT_GAP) return
    lastStep.current = now
    move(dir)
  }

  const left = game.sheep.length
  const inGame = phase !== 'menu'

  return (
    // un clic n'importe où dans le bloc suffit à lancer le son et l'ambiance de la ferme
    <section
      ref={sectionRef}
      className={`sheep sheep--${phase}`}
      id="enigme"
      aria-label="Énigme : le loup dans la bergerie"
      onKeyDown={onKeyDown}
      onPointerDown={() => sound()}
    >
      <div
        ref={stageRef}
        className="sheep__stage"
        tabIndex={0}
        role="application"
        aria-label="Énigme du loup et des moutons : Entrée pour jouer ; en partie, flèches ou ZQSD pour bouger, Retour arrière pour annuler, R pour recommencer, Échap pour le menu"
      >
        {status === 'loading' && <p className="sheep__status">Les moutons arrivent…</p>}
        {status === 'no-3d' && <p className="sheep__status">Ton navigateur n’affiche pas la 3D : l’énigme a besoin de WebGL.</p>}
      </div>

      {/* menu principal, sur la ferme floutée */}
      {phase === 'menu' && (
        <div className="sheep__veil">
          <div className="sheep__card sheep__menu">
            <p className="sheep__kicker">
              <span className="tilt-square" aria-hidden="true" />
              Une énigme
            </p>
            <h2 className="sheep__title">
              Le loup dans la bergerie
            </h2>
            <p className="sheep__hint">
              Tu es le loup. Pousse les moutons, sur l’herbe seulement : deux moutons qui se touchent éclatent. Fais-les
              tous disparaître, sans en laisser un seul tout seul !
            </p>
            <button type="button" className="sheep__cta" onClick={start} disabled={status === 'no-3d'}>
              Jouer
            </button>
            <p className="sheep__menu-keys" aria-hidden="true">
              ou <kbd>Entrée</kbd>
            </p>
          </div>
        </div>
      )}

      {inGame && (
        <div className="sheep__hud">
          <p className="sheep__counts" aria-live="polite">
            <strong>{left}</strong> {left > 1 ? 'moutons' : 'mouton'}
          </p>
          <div className="sheep__tools">
            <button type="button" className="sheep__tool" onClick={undo} disabled={!canUndo || phase !== 'playing'} aria-label="Annuler le dernier pas">
              <FontAwesomeIcon icon={faRotateLeft} />
            </button>
            <button type="button" className="sheep__tool" onClick={reset} disabled={phase !== 'playing' || !canUndo} aria-label="Recommencer">
              <FontAwesomeIcon icon={faRotateRight} />
            </button>
            <button type="button" className="sheep__tool" onClick={toggleSound} aria-pressed={!muted} aria-label={muted ? 'Activer le son' : 'Couper le son'}>
              <FontAwesomeIcon icon={muted ? faVolumeXmark : faVolumeHigh} />
            </button>
            <button type="button" className="sheep__tool" onClick={() => setPhase('paused')} disabled={phase !== 'playing'} aria-label="Menu">
              <FontAwesomeIcon icon={faPause} />
            </button>
          </div>
        </div>
      )}

      {phase === 'playing' && (
        <>
          <p className="sheep__keys" aria-hidden="true">
            <kbd>↑</kbd>
            <kbd>←</kbd>
            <kbd>↓</kbd>
            <kbd>→</kbd> ou <kbd>Z</kbd>
            <kbd>Q</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> bouger · <kbd>⌫</kbd> annuler · <kbd>R</kbd> recommencer · <kbd>Échap</kbd> menu
          </p>

          {/* au doigt : une croix directionnelle */}
          <div className="sheep__pad" role="group" aria-label="Déplacer le loup">
            {(
              [
                ['up', faArrowUp, 'Haut'],
                ['left', faArrowLeft, 'Gauche'],
                ['right', faArrowRight, 'Droite'],
                ['down', faArrowDown, 'Bas'],
              ] as const
            ).map(([dir, icon, label]) => (
              <button
                key={dir}
                type="button"
                className={`sheep__pad-btn sheep__pad-btn--${dir}`}
                // au doigt, dès l'appui (pas au relevé) : aucune latence ; le clic ne sert qu'au clavier
                onPointerDown={(e) => {
                  e.preventDefault()
                  move(dir)
                }}
                onClick={(e) => {
                  if (e.detail === 0) move(dir)
                }}
                aria-label={label}
              >
                <FontAwesomeIcon icon={icon} />
              </button>
            ))}
          </div>
        </>
      )}

      {phase === 'paused' && (
        <div className="sheep__veil">
          <div className="sheep__card" role="dialog" aria-modal="true" aria-labelledby="sheep-pause-title">
            <p id="sheep-pause-title" className="sheep__card-title">
              Pause
            </p>
            <p className="sheep__card-text">Quitter la partie te ramène au menu, et la bergerie repart de zéro.</p>
            <div className="sheep__actions">
              <button ref={pauseRef} type="button" className="sheep__cta" onClick={() => setPhase('playing')}>
                Continuer
              </button>
              <button type="button" className="sheep__ghost" onClick={quit}>
                Quitter
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'over' && (
        <div className="sheep__card sheep__flash sheep__flash--over" role="status" style={{ animationDelay: `${OVER_AFTER}ms` }}>
          <p className="sheep__card-title">Raté !</p>
          <p className="sheep__card-text">Un mouton se retrouve tout seul… On recommence.</p>
        </div>
      )}

      {phase === 'won' && (
        <div className="sheep__card sheep__flash sheep__flash--won" role="status">
          <p className="sheep__card-title">Bergerie vide !</p>
          <p className="sheep__card-text">Plus un seul mouton : bien joué, le loup.</p>
          <div className="sheep__actions">
            <button type="button" className="sheep__cta" onClick={reset}>
              Rejouer
            </button>
            <button type="button" className="sheep__ghost" onClick={quit}>
              Quitter
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default SheepBlock
