import { ReactNode, useEffect, useState } from 'react'
import './WorkflowDiagram.scss'

const defaultSteps: WorkflowStep[] = [
  {
    icon: (
      <svg viewBox="0 0 100 100" className="notion-icon" xmlns="http://www.w3.org/2000/svg">
        <rect width="100" height="100" rx="18" fill="#fff" />
        <path d="M20 22c0-3.3 2.7-6 6-6h48c3.3 0 6 2.7 6 6v56c0 3.3-2.7 6-6 6H26c-3.3 0-6-2.7-6-6V22z" fill="#fff" stroke="#ddd" strokeWidth="2" />
        <text x="50" y="68" textAnchor="middle" fontSize="52" fontWeight="bold" fontFamily="Georgia, serif" fill="#000">N</text>
      </svg>
    ),
    label: 'Notion',
    desc: 'Je consulte mes tâches',
  },
  {
    icon: <span className="step-emoji">💻</span>,
    label: 'Développement',
    desc: 'Je code la fonctionnalité',
  },
  {
    icon: <span className="step-emoji">✅</span>,
    label: 'Validation',
    desc: 'Revue par les collègues',
  },
  {
    icon: <span className="step-emoji">🚀</span>,
    label: 'Production',
    desc: 'Déploiement via CI/CD',
  },
]

export interface WorkflowStep {
  icon: ReactNode
  label: string
  desc: string
}

interface WorkflowDiagramProps {
  title?: string
  steps?: WorkflowStep[]
}

const FILL_MS = 1800

function WorkflowDiagram({ title = 'Mon workflow quotidien', steps = defaultSteps }: WorkflowDiagramProps) {
  const [activeStep, setActiveStep] = useState(0)

  useEffect(() => {
    const id = setInterval(() => {
      setActiveStep(prev => (prev + 1) % steps.length)
    }, 2000)
    return () => clearInterval(id)
  }, [steps.length])

  return (
    <div className="workflow-diagram">
      <h3 className="workflow-title">{title}</h3>
      <div className="workflow-steps">
        {steps.map((step, i) => (
          <div key={step.label} className="workflow-step-wrapper">
            <div className={`workflow-step ${i <= activeStep ? 'active' : ''} ${i === activeStep ? 'current' : ''}`}>
              <div className="step-icon-wrapper">{step.icon}</div>
              <div className="step-label">{step.label}</div>
              <div className="step-desc">{step.desc}</div>
            </div>
            {i < steps.length - 1 && (
              <div className="workflow-connector">
                <div className="connector-track">
                  {/* Remplissage en CSS (transform) : plus de setState à chaque frame */}
                  <div
                    key={i === activeStep ? `fill-${activeStep}` : `fill-${i}`}
                    className={`connector-fill ${i < activeStep ? 'is-done' : ''} ${i === activeStep ? 'is-filling' : ''}`}
                    style={{ animationDuration: `${FILL_MS}ms` }}
                  />
                </div>
                <div
                  key={i === activeStep ? `arrow-${activeStep}` : `arrow-${i}`}
                  className={`connector-arrow ${i < activeStep ? 'visible' : ''} ${i === activeStep ? 'is-arriving' : ''}`}
                  style={{ animationDelay: `${FILL_MS}ms` }}
                >
                  ▶
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default WorkflowDiagram
