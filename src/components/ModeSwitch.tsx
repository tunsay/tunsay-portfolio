import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faBriefcase, faGamepad } from '@fortawesome/free-solid-svg-icons'
import { Mode, useMode } from './ModeContext'
import './ModeSwitch.scss'

// Valise = le travail, manette = les loisirs. Pour changer l'icône des loisirs :
// importer une autre icône de free-solid-svg-icons et la mettre ci-dessous.
const OPTIONS: {
  mode: Mode
  icon: typeof faBriefcase
  label: string
  title: string
}[] = [
  {
    mode: 'job',
    icon: faBriefcase,
    label: 'Pro',
    title: 'Voir la partie professionnelle',
  },
  {
    mode: 'hobby',
    icon: faGamepad,
    label: 'Loisirs',
    title: 'Voir la partie loisirs',
  },
]

/**
 * Sélecteur Pro / Loisirs. Deux exemplaires existent dans la page, un seul est
 * visible à la fois (CSS) : « corner » en haut à gauche sur grand écran,
 * « inline » dans la barre du haut sur mobile, où le coin est déjà pris par le
 * titre centré.
 */
function ModeSwitch({
  variant,
  hidden = false,
}: {
  variant: 'corner' | 'inline'
  /** Masqué en même temps que le header quand on défile vers le bas */
  hidden?: boolean
}) {
  const { target, setMode } = useMode()

  return (
    <div
      className={`mode-switch mode-switch--${variant}${hidden ? ' is-hidden' : ''}`}
      role="group"
      aria-label="Choisir la partie à afficher"
      data-active={target}
    >
      <span className="mode-switch__thumb" aria-hidden="true" />
      {OPTIONS.map((o) => (
        <button
          key={o.mode}
          type="button"
          className={`mode-switch__btn${target === o.mode ? ' is-active' : ''}`}
          aria-pressed={target === o.mode}
          aria-label={o.title}
          title={o.title}
          onClick={() => setMode(o.mode)}
        >
          <FontAwesomeIcon icon={o.icon} className="mode-switch__icon" />
          <span className="mode-switch__label">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export default ModeSwitch
