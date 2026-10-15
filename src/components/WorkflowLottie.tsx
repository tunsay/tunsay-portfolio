import { CSSProperties, useEffect, useRef, useState } from 'react'
import type { AnimationItem } from 'lottie-web'
import manifest from '../assets/lottie/manifest.json'
import './WorkflowLottie.scss'

/**
 * Diagrammes du site (workflow quotidien, chaînes DevSecOps) : une animation
 * Lottie (générée par scripts/build-workflow-lottie.mjs) et, dessous, les
 * libellés en HTML. Le lecteur et le JSON ne sont chargés que lorsque le bloc
 * approche de l'écran ; l'animation se met en pause hors écran et reste figée
 * pour les visiteurs qui limitent les animations.
 */

export type WorkflowAnimation = 'workflow' | 'ssf' | 'appsec'

export interface WorkflowStepText {
  label: string
  desc: string
}

const DEFAULT_STEPS: WorkflowStepText[] = [
  { label: 'Notion', desc: 'Je consulte mes tâches' },
  { label: 'Développement', desc: 'Je code la fonctionnalité' },
  { label: 'Validation', desc: 'Revue par les collègues' },
  { label: 'Production', desc: 'Déploiement via CI/CD' },
]

type Loader = () => Promise<{ default: object }>

// Un import par fichier : chaque animation devient son propre petit morceau de code
const LOADERS: Record<WorkflowAnimation, { h: Loader; v: Loader }> = {
  workflow: {
    h: () => import('../assets/lottie/workflow-h.json'),
    v: () => import('../assets/lottie/workflow-v.json'),
  },
  ssf: {
    h: () => import('../assets/lottie/ssf-h.json'),
    v: () => import('../assets/lottie/ssf-v.json'),
  },
  appsec: {
    h: () => import('../assets/lottie/appsec-h.json'),
    v: () => import('../assets/lottie/appsec-v.json'),
  },
}

// En dessous de cette largeur : version verticale, libellés à droite
const NARROW = '(max-width: 640px)'

function useNarrow() {
  const [narrow, setNarrow] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia(NARROW).matches
  )
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(NARROW)
    const onChange = () => setNarrow(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return narrow
}

interface WorkflowLottieProps {
  title?: string
  steps?: WorkflowStepText[]
  animation?: WorkflowAnimation
}

function WorkflowLottie({
  title = 'Mon workflow quotidien',
  steps = DEFAULT_STEPS,
  animation = 'workflow',
}: WorkflowLottieProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const holderRef = useRef<HTMLDivElement>(null)
  const narrow = useNarrow()
  const [near, setNear] = useState(false)
  const [ready, setReady] = useState(false)

  const size = manifest[animation][narrow ? 'v' : 'h']

  // Charger seulement quand le bloc approche de l'écran
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '400px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let cancelled = false
    let anim: AnimationItem | undefined
    let visibility: IntersectionObserver | undefined

    ;(async () => {
      const [{ default: lottie }, { default: data }] = await Promise.all([
        import('lottie-web/build/player/lottie_light'),
        LOADERS[animation][narrow ? 'v' : 'h'](),
      ])
      const holder = holderRef.current
      if (cancelled || !holder) return

      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      anim = lottie.loadAnimation({
        container: holder,
        renderer: 'svg',
        loop: true,
        autoplay: false,
        // lottie-web modifie les données qu'on lui donne : on lui passe une copie
        animationData: JSON.parse(JSON.stringify(data)),
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
      })

      anim.addEventListener('DOMLoaded', () => {
        if (cancelled || !anim) return
        setReady(true)
        if (reduced) {
          // image figée : toutes les étapes sont allumées (repère « poster » du JSON)
          anim.goToAndStop('poster')
          return
        }
        // joue seulement quand il est visible
        visibility = new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) anim?.play()
          else anim?.pause()
        })
        visibility.observe(holder)
      })
    })()

    return () => {
      cancelled = true
      visibility?.disconnect()
      anim?.destroy()
      setReady(false)
    }
  }, [near, narrow, animation])

  return (
    <div className="workflow-lottie">
      <h3 className="workflow-lottie__title">{title}</h3>
      <div
        ref={stageRef}
        className="workflow-lottie__stage"
        style={{ '--steps': steps.length } as CSSProperties}
      >
        <div
          ref={holderRef}
          className={`workflow-lottie__anim${ready ? ' is-ready' : ''}`}
          style={{ aspectRatio: `${size.w} / ${size.h}` }}
          aria-hidden="true"
        />
        <ol className="workflow-lottie__steps">
          {steps.map((step) => (
            <li key={step.label}>
              <span className="workflow-lottie__label">{step.label}</span>
              <span className="workflow-lottie__desc">{step.desc}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

export default WorkflowLottie
