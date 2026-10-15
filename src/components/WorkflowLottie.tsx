import { CSSProperties, useEffect, useState } from 'react'
import manifest from '../assets/lottie/manifest.json'
import LottiePlayer from './LottiePlayer'
import './WorkflowLottie.scss'

/**
 * Diagrammes du site (workflow quotidien, chaînes DevSecOps) : une animation
 * Lottie (générée par scripts/build-workflow-lottie.mjs) et, dessous, les
 * libellés en HTML. Le chargement, la pause hors écran et l'image figée pour
 * le mouvement réduit sont gérés par LottiePlayer.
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

// Un import par fichier : chaque animation devient son propre petit morceau de code
const LOADERS = {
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
  const narrow = useNarrow()
  const orientation = narrow ? 'v' : 'h'
  const size = manifest[animation][orientation]

  return (
    <div className="workflow-lottie">
      <h3 className="workflow-lottie__title">{title}</h3>
      <div
        className="workflow-lottie__stage"
        style={{ '--steps': steps.length } as CSSProperties}
      >
        <LottiePlayer
          className="workflow-lottie__anim"
          load={LOADERS[animation][orientation]}
          width={size.w}
          height={size.h}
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
