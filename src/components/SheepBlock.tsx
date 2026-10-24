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
import { Dir, GameState, SECRETS, SECRET_LEVEL, UFO_LEVEL, initialState, isLastLevel, isSpin, sleepersOf, step } from './sheep/level'
import type { FarmSfx } from './sheep/sfx'
import type { Hotspot, SecretStage, SheepScene } from './sheep/scene'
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

/** fin de niveau : on laisse les moutons éclater et le loup fêter ça avant de montrer la flèche */
const SECRET_AFTER = 2400
/** bout du chemin : l'écran défile vers le niveau suivant, le loup y entre, la barrière se ferme */
const TRAVEL_MS = 2200
/** l'OVNI : il descend, emporte le loup vers les étoiles et le dépose au niveau suivant */
const ABDUCT_MS = 5800
/** directions gardées en mémoire pour reconnaître les tours sur soi-même */
const SPIN_MEMORY = 40

/**
 * - menu : l'écran d'accueil du jeu, sur la ferme floutée. La page défile normalement.
 * - playing : la partie. Le clavier et la page sont au jeu ; Échap ouvre la pause.
 * - paused : continuer, ou quitter (retour au menu).
 * - over : il reste un mouton seul, impossible de finir : on recommence tout seul.
 * - secret : bergerie vide, il y a un niveau après. Les flèches rouges guident la combinaison
 *   (3 clics sur la lucarne, 1 sur la porte, puis la barrière) ; le loup se déplace encore,
 *   pour prendre le chemin une fois la barrière ouverte. (Qui connaît la combinaison peut la
 *   faire sans finir le niveau : rien ne la montre, seuls des bruits de bois répondent.)
 * - travel : le loup est au bout du chemin, l'écran défile vers le niveau suivant.
 * - won : bergerie vide au dernier niveau.
 */
type Phase = 'menu' | 'playing' | 'paused' | 'over' | 'secret' | 'travel' | 'won'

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
  /** la phase à retrouver en sortant de la pause */
  const beforePause = useRef<Phase>('playing')
  /** le niveau affiché par la scène 3D (le changer la reconstruit) */
  const shownLevel = useRef(0)
  /** combinaison du passage secret : étape en cours et clics sur la lucarne */
  const secretRef = useRef<SecretStage>('window')
  /** la bergerie est vide : flèches, curseur et sons de validation */
  const guided = useRef(false)
  const windowHits = useRef(0)
  /** les dernières directions jouées (les tours sur soi-même appellent l'OVNI) */
  const spins = useRef<Dir[]>([])
  /** les dormeurs déjà réveillés (niveau de nuit) */
  const woken = useRef(new Set<number>())
  /** un des dormeurs a disparu : le gros mouton ne viendra plus (jusqu'à ce qu'on recommence le niveau) */
  const brokenEgg = useRef(false)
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

  // stables (elles ne touchent qu'à des refs) : on peut s'en servir dans les autres callbacks
  const showSecret = useCallback((stage: SecretStage) => {
    secretRef.current = stage
    sceneRef.current?.setSecret(stage, guided.current)
  }, [])

  /** la combinaison repart de zéro, en silence (rien ne la montre tant que la bergerie n'est pas vide) */
  const hideSecret = useCallback(() => {
    windowHits.current = 0
    guided.current = false
    showSecret('window')
  }, [showSecret])

  /** remet un niveau au départ (par défaut le niveau en cours) : moutons qui retombent du ciel, passage refermé */
  const restart = useCallback((level = gameRef.current.level) => {
    clearTimers()
    history.current = []
    spins.current = []
    woken.current.clear()
    brokenEgg.current = false
    const fresh = initialState(level)
    commit(fresh)
    const scene = sceneRef.current
    if (scene) {
      if (shownLevel.current !== level) {
        shownLevel.current = level
        scene.loadLevel(fresh)
      } else {
        scene.setSecret(null)
        scene.showSpinHint(false)
        scene.restore(fresh)
        // les dormeurs se rendorment
        scene.setSleepers(sleepersOf(level))
      }
    }
    hideSecret()
  }, [hideSecret])

  const start = () => {
    sound()
    restart(0)
    setPhase('playing')
    // le bloc bien calé à l'écran pendant la partie
    sectionRef.current?.scrollIntoView({ block: 'start' })
  }

  /** retour au menu : la partie est abandonnée, on repartira du premier niveau */
  const quit = useCallback(() => {
    if (phaseRef.current === 'menu') return
    restart(0)
    setPhase('menu')
  }, [restart])
  const quitRef = useRef(quit)
  quitRef.current = quit

  const move = useCallback(
    (dir: Dir) => {
      const p = phaseRef.current
      if (p !== 'playing' && p !== 'secret') return
      const current = gameRef.current
      sound()
      const { state, outcome } = step(current, dir)
      if (outcome.kind !== 'blocked') {
        history.current.push(current)
        if (history.current.length > UNDO_DEPTH) history.current.shift()
        commit(state)
      }
      sceneRef.current?.play(state, outcome)

      // un dormeur cogné se réveille ; les cinq réveillés, le gros mouton de la crypte arrive.
      // Mais qu'un seul des cinq disparaisse, et c'est fini pour cette partie du niveau (même
      // en revenant en arrière) : seul « Recommencer » rouvre le secret
      const sleepers = sleepersOf(state.level)
      if (sleepers.some((id) => !state.sheep.some((s) => s.id === id))) brokenEgg.current = true
      const bumped = outcome.kind === 'blocked' ? outcome.sheep : outcome.kind === 'push' ? outcome.sheep : undefined
      if (bumped !== undefined && sleepers.includes(bumped) && !woken.current.has(bumped)) {
        woken.current.add(bumped)
        sceneRef.current?.wake(bumped)
        if (woken.current.size === sleepers.length && !brokenEgg.current && sceneRef.current) {
          woken.current.clear()
          clearTimers()
          const next = initialState(SECRET_LEVEL)
          history.current = []
          shownLevel.current = next.level
          setPhase('travel')
          const seconds = sceneRef.current.charge(next)
          // le compteur ne dévoile le niveau secret qu'à l'atterrissage
          later(seconds * 1000 + 100, () => {
            commit(next)
            hideSecret()
            setPhase('playing')
          })
          return
        }
      }

      // cinq tours sur soi-même (droite, bas, gauche, haut…), même contre un mur : l'OVNI arrive
      spins.current = [...spins.current.slice(-SPIN_MEMORY), dir]
      if (state.level < UFO_LEVEL && isSpin(spins.current)) {
        spins.current = []
        clearTimers()
        const next = initialState(UFO_LEVEL)
        history.current = []
        commit(next)
        shownLevel.current = next.level
        setPhase('travel')
        sceneRef.current?.abduct(next)
        later(ABDUCT_MS, () => {
          hideSecret()
          setPhase('playing')
        })
        return
      }

      if (outcome.kind === 'exit') {
        // au bout du chemin : l'écran défile vers le niveau suivant, le loup va à son point de départ
        clearTimers()
        const next = initialState(state.level + 1)
        history.current = []
        commit(next)
        shownLevel.current = next.level
        setPhase('travel')
        sfxRef.current?.whoosh()
        sceneRef.current?.travel(next)
        later(TRAVEL_MS, () => {
          hideSecret()
          setPhase('playing')
        })
        return
      }
      if (p !== 'playing') return
      if (state.sheep.length === 0) {
        if (isLastLevel(state.level)) {
          setPhase('won')
        } else {
          // le secret se révèle, après la fête : la combinaison de la grange (là où on en est,
          // flèche et curseur), ou le carré rouge où tourner pour appeler l'OVNI
          setPhase('secret')
          later(SECRET_AFTER, () => {
            guided.current = true
            if (SECRETS[state.level] === 'ufo') sceneRef.current?.showSpinHint(true)
            else showSecret(secretRef.current ?? 'window')
          })
        }
      }
      if (state.sheep.length === 1) {
        // un mouton seul ne pourra jamais éclater : partie perdue, on recommence tout seul
        setPhase('over')
        later(RETRY_AFTER, () => {
          restart()
          setPhase('playing')
        })
      }
    },
    [sound, restart, hideSecret, showSecret]
  )

  /**
   * Un clic sur la lucarne, la porte ou la barrière (cette dernière seulement après les deux
   * autres). La bonne suite : lucarne × 3, porte × 1, puis la barrière, qui s'ouvre et trace le
   * chemin. Une erreur remet la combinaison à zéro. Bergerie vide : tintements, toc toc et
   * « bzzz » ; sinon, rien que des bruits de bois, qui ne trahissent rien.
   */
  const pick = useCallback(
    (spot: Hotspot) => {
      const p = phaseRef.current
      if (p !== 'playing' && p !== 'secret') return
      const sfx = sound()
      const loud = guided.current
      const stage = secretRef.current
      if (stage === 'window' && spot === 'window') {
        windowHits.current += 1
        if (loud) sfx?.chime(windowHits.current)
        else sfx?.wood()
        if (windowHits.current === 3) showSecret('door')
      } else if (stage === 'door' && spot === 'door') {
        if (loud) {
          sfx?.knock()
          sfx?.unlock()
        } else sfx?.wood()
        showSecret('fence')
      } else if (stage === 'fence' && spot === 'fence') {
        sfx?.creak()
        showSecret('open')
        commit({ ...gameRef.current, exitOpen: true })
      } else {
        windowHits.current = 0
        if (loud) sfx?.wrong()
        else sfx?.wood()
        showSecret('window')
      }
    },
    [sound, showSecret]
  )
  const pickRef = useRef(pick)
  pickRef.current = pick

  const undo = useCallback(() => {
    if (phaseRef.current !== 'playing') return
    const previous = history.current.pop()
    if (!previous) return
    spins.current = []
    sound()?.undo()
    // la barrière reste comme elle est : l'ouvrir n'est pas un pas
    const back = { ...previous, exitOpen: gameRef.current.exitOpen }
    commit(back)
    sceneRef.current?.restore(back)
  }, [sound])

  const reset = () => {
    const p = phaseRef.current
    if (p !== 'playing' && p !== 'won' && p !== 'secret') return
    sound()?.undo()
    restart()
    setPhase('playing')
  }

  const pause = () => {
    const p = phaseRef.current
    if (p !== 'playing' && p !== 'secret') return
    beforePause.current = p
    setPhase('paused')
  }

  const resume = () => setPhase(beforePause.current)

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
            scene = new Scene(stage, gameRef.current, {
              sound: () => sfxRef.current,
              onPick: (spot) => pickRef.current(spot),
            })
            shownLevel.current = gameRef.current.level
            scene.setSecret(secretRef.current, guided.current)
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
    if (phase === 'playing' || phase === 'secret') stageRef.current?.focus({ preventScroll: true })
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
      if (p === 'paused') resume()
      else pause()
      return
    }
    if (p !== 'playing' && p !== 'secret') {
      // pendant un message (raté, gagné, pause, passage) : les flèches ne font rien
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
  const moving = phase === 'playing' || phase === 'secret'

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
            <span className="sheep__level">{game.level === SECRET_LEVEL ? 'Niveau secret' : `Niveau ${game.level + 1}`}</span>
            <strong>{left}</strong> {left > 1 ? 'moutons' : 'mouton'}
          </p>
          <div className="sheep__tools">
            <button type="button" className="sheep__tool" onClick={undo} disabled={!canUndo || phase !== 'playing'} aria-label="Annuler le dernier pas">
              <FontAwesomeIcon icon={faRotateLeft} />
            </button>
            <button type="button" className="sheep__tool" onClick={reset} disabled={!moving || !canUndo} aria-label="Recommencer">
              <FontAwesomeIcon icon={faRotateRight} />
            </button>
            <button type="button" className="sheep__tool" onClick={toggleSound} aria-pressed={!muted} aria-label={muted ? 'Activer le son' : 'Couper le son'}>
              <FontAwesomeIcon icon={muted ? faVolumeXmark : faVolumeHigh} />
            </button>
            <button type="button" className="sheep__tool" onClick={pause} disabled={!moving} aria-label="Menu">
              <FontAwesomeIcon icon={faPause} />
            </button>
          </div>
        </div>
      )}

      {phase === 'secret' && (
        <p className="sheep__keys sheep__secret" role="status">
          {SECRETS[game.level] === 'ufo'
            ? 'Bergerie vide ! Va dans le carré rouge et tourne dans le sens des aiguilles d’une montre… jusqu’à ce qu’il se passe quelque chose.'
            : game.exitOpen
              ? 'Le passage est ouvert : prends le chemin derrière la barrière.'
              : 'Bergerie vide ! Un passage se cache… suis la flèche rouge.'}
        </p>
      )}

      {moving && (
        <>
          <p className={`sheep__keys${phase === 'secret' ? ' sheep__keys--secret' : ''}`} aria-hidden="true">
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
              <button ref={pauseRef} type="button" className="sheep__cta" onClick={resume}>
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
