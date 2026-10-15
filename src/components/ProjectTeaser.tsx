import {
  CSSProperties,
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import TeaserScene, {
  IDLE_POSE,
  PoseKey,
  SCENE_TARGETS,
  SCENE_VIEWBOX,
  SCREEN_CENTER,
} from './TeaserScene'
import './ProjectTeaser.scss'

/**
 * Scène d'introduction du bloc Sinéliance : un dev de dos devant son PC,
 * entouré de six phrases reliées par de simples traits.
 * Survoler une phrase fait tourner sa tête vers elle ; un clic zoome sur
 * l'écran et laisse place au bloc détaillé (`children`).
 * Quand le bloc sort de l'écran, la scène revient et rejoue son animation.
 */

/** Chiffre mis en valeur dans une phrase (compte jusqu'à sa valeur) */
type Figure = { prefix?: string; value: number; suffix?: string }
type Part = string | Figure

type Phrase = {
  parts: Part[]
  side: 'left' | 'right'
  /** position verticale (unités du plan 160 × 90) */
  y: number
  /** point du dessin où s'accroche le trait (voir SCENE_TARGETS) */
  target: string
  /** pose du personnage quand la phrase est survolée : il la regarde */
  pose: PoseKey
}

/* Chiffres tirés du bloc détaillé (Realizations) :
   +80 %, +60 %, 2 environnements ; « 0 pipeline à mon arrivée » vient de
   « inexistants avant mon arrivée » ; « 2 contrôles » = SonarQube + OWASP ZAP. */
const PHRASES: Phrase[] = [
  {
    side: 'left',
    y: 14,
    target: 'laptopTopLeft',
    pose: '1m', // en haut à gauche
    parts: ['Je corrige les bugs'],
  },
  {
    side: 'left',
    y: 45,
    target: 'shoulderLeft',
    pose: '3m', // à gauche
    parts: ['Je crée ', { value: 2 }, ' environnements : prod et dev'],
  },
  {
    side: 'left',
    y: 76,
    target: 'lowerLeft',
    pose: '4', // en bas à gauche
    parts: [
      'Je fais gagner ',
      { prefix: '+', value: 60, suffix: ' %' },
      ' de productivité à l’équipe',
    ],
  },
  {
    side: 'right',
    y: 14,
    target: 'laptopTopRight',
    pose: '1', // en haut à droite
    parts: [
      'J’automatise ',
      { value: 2 },
      ' contrôles : SonarQube et OWASP ZAP',
    ],
  },
  {
    side: 'right',
    y: 45,
    target: 'shoulderRight',
    pose: '3', // à droite
    parts: ['Je crée la CI/CD GitLab : ', { value: 0 }, ' pipeline à mon arrivée'],
  },
  {
    side: 'right',
    y: 76,
    target: 'lowerRight',
    pose: '6', // en bas à droite
    parts: [
      'J’optimise le site : ',
      { prefix: '+', value: 80, suffix: ' %' },
      ' plus rapide',
    ],
  },
]

/* ── Plan de la scène : 160 × 90 unités, scène centrée sur 46 % de la largeur ── */

const PLAN_W = 160
const PLAN_H = 90
const SCENE_W_U = PLAN_W * 0.46
const SCENE_LEFT_U = (PLAN_W - SCENE_W_U) / 2
const SCENE_SCALE = SCENE_W_U / SCENE_VIEWBOX.w
const SCENE_TOP_U = (PLAN_H - SCENE_VIEWBOX.h * SCENE_SCALE) / 2

/** Coordonnées du dessin → coordonnées du plan */
const toPlan = ([x, y]: [number, number]): [number, number] => [
  SCENE_LEFT_U + (x - SCENE_VIEWBOX.x) * SCENE_SCALE,
  SCENE_TOP_U + (y - SCENE_VIEWBOX.y) * SCENE_SCALE,
]

/** Le zoom vise le centre de l'écran de l'ordinateur */
const ZOOM_Y = (toPlan(SCREEN_CENTER)[1] / PLAN_H) * 100

const LEFT_EDGE = 42
const RIGHT_EDGE = 118
const ZOOM_MS = 1100
const DETAIL_MOUNT_MS = 450
const FIRST_PHRASE_S = 1.35
const PHRASE_STEP_S = 0.45

type Phase = 'idle' | 'zoom' | 'open'

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Nombre qui monte jusqu'à sa valeur quand la phrase apparaît */
function FigureNumber({
  figure,
  start,
  delay,
}: {
  figure: Figure
  start: boolean
  delay: number
}) {
  const { prefix = '', value, suffix = '' } = figure
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0))

  useEffect(() => {
    if (prefersReducedMotion() || value === 0) {
      setShown(value)
      return
    }
    setShown(0)
    if (!start) return
    let raf = 0
    let t0 = 0
    const id = window.setTimeout(() => {
      const tick = (t: number) => {
        if (!t0) t0 = t
        const p = Math.min(1, (t - t0) / 1100)
        setShown(Math.round(value * (1 - (1 - p) ** 3)))
        if (p < 1) raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }, delay * 1000)
    return () => {
      window.clearTimeout(id)
      cancelAnimationFrame(raf)
    }
  }, [start, value, delay])

  return (
    <span className="teaser-num">
      {/* la valeur finale réserve la largeur : le texte ne bouge pas pendant le compte */}
      <span className="teaser-num__ghost" aria-hidden="true">
        {prefix}
        {value}
        {suffix}
      </span>
      <span className="teaser-num__live" aria-hidden="true">
        {prefix}
        {shown}
        {suffix}
      </span>
      <span className="visually-hidden">
        {prefix}
        {value}
        {suffix}
      </span>
    </span>
  )
}

function ProjectTeaser({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  // Phrase actuellement pointée : le personnage prend la pose qui la regarde
  const [hovered, setHovered] = useState<number | null>(null)
  const pose = hovered === null ? IDLE_POSE : PHRASES[hovered].pose

  const phaseRef = useRef<Phase>('idle')
  phaseRef.current = phase

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (phaseRef.current === 'open') {
          // Le détail est sorti de l'écran : on rétablit la scène, qui
          // rejouera son animation au prochain passage.
          if (!entry.isIntersecting) {
            setPhase('idle')
            setVisible(false)
          }
        } else if (
          phaseRef.current === 'idle' &&
          entry.intersectionRatio >= 0.4
        ) {
          setVisible(true)
        }
      },
      { threshold: [0, 0.4] }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Le détail est monté en cours de zoom (et non au clic) pour ne pas
  // faire saccader le début de l'animation.
  const [detailReady, setDetailReady] = useState(false)

  useEffect(() => {
    if (phase !== 'zoom') {
      setDetailReady(false)
      return
    }
    const mount = window.setTimeout(() => setDetailReady(true), DETAIL_MOUNT_MS)
    const done = window.setTimeout(() => setPhase('open'), ZOOM_MS)
    return () => {
      window.clearTimeout(mount)
      window.clearTimeout(done)
    }
  }, [phase])

  const open = useCallback(() => {
    setPhase(prefersReducedMotion() ? 'open' : 'zoom')
  }, [])

  const showScene = phase !== 'open'
  const showDetail = phase === 'open' || (phase === 'zoom' && detailReady)

  return (
    <div
      ref={ref}
      className={[
        'teaser',
        visible ? 'in-view' : '',
        phase === 'zoom' ? 'is-zooming' : '',
        phase === 'open' ? 'is-open' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showScene && (
        <div className="teaser-stage">
          <div
            className="teaser-zoom"
            style={
              {
                '--zoom-y': `${ZOOM_Y}%`,
                '--zoom-shift': `${50 - ZOOM_Y}%`,
              } as CSSProperties
            }
          >
            {/* Traits qui relient les phrases au dessin */}
            <svg
              className="teaser-lines"
              viewBox={`0 0 ${PLAN_W} ${PLAN_H}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {PHRASES.map((p, i) => {
                const [tx, ty] = toPlan(SCENE_TARGETS[p.target])
                const sx = p.side === 'left' ? LEFT_EDGE + 1 : RIGHT_EDGE - 1
                const mx = p.side === 'left' ? sx + 5 : sx - 5
                return (
                  <g key={i} style={{ '--i': i } as CSSProperties}>
                    <path
                      className={`teaser-line${hovered === i ? ' is-active' : ''}`}
                      pathLength={1}
                      d={`M${sx} ${p.y} H${mx} L${tx.toFixed(2)} ${ty.toFixed(2)}`}
                    />
                    <ellipse
                      className={`teaser-dot${hovered === i ? ' is-active' : ''}`}
                      cx={tx}
                      cy={ty}
                      rx="0.55"
                      ry="0.55"
                    />
                  </g>
                )
              })}
            </svg>

            <ul className="teaser-phrases">
              {PHRASES.map((p, i) => (
                <li
                  key={i}
                  className={`teaser-phrase teaser-phrase--${p.side}`}
                  onPointerEnter={() => setHovered(i)}
                  onPointerLeave={() =>
                    setHovered((h) => (h === i ? null : h))
                  }
                  onClick={open}
                  style={
                    {
                      '--i': i,
                      '--y': `${(p.y / PLAN_H) * 100}%`,
                      '--x':
                        p.side === 'left'
                          ? `${((PLAN_W - LEFT_EDGE) / PLAN_W) * 100}%`
                          : `${(RIGHT_EDGE / PLAN_W) * 100}%`,
                    } as CSSProperties
                  }
                >
                  {p.parts.map((part, j) =>
                    typeof part === 'string' ? (
                      part
                    ) : (
                      <FigureNumber
                        key={j}
                        figure={part}
                        start={visible}
                        delay={FIRST_PHRASE_S + i * PHRASE_STEP_S + 0.15}
                      />
                    )
                  )}
                </li>
              ))}
            </ul>

            <button
              type="button"
              className="teaser-hit"
              onClick={open}
              aria-label="Voir le détail de mes réalisations chez Sinéliance"
            >
              <TeaserScene pose={pose} />
            </button>
          </div>
        </div>
      )}

      {showDetail && <div className="teaser-detail">{children}</div>}
    </div>
  )
}

export default ProjectTeaser
