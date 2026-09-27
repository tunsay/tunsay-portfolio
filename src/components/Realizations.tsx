import './Realizations.scss'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import {
  faPalette,
  faBolt,
  faShieldHalved,
  faServer,
  faChartLine,
  faCode,
  faBug,
} from '@fortawesome/free-solid-svg-icons'
import { faGitlab } from '@fortawesome/free-brands-svg-icons'

export interface Realization {
  icon: IconDefinition
  title: string
  desc: string
  /** Chiffre clé : s'il est présent, la réalisation est affichée en grand */
  metric?: string
  metricLabel?: string
}

const defaultItems: Realization[] = [
  {
    icon: faBolt,
    metric: '+80%',
    metricLabel: 'plus rapide',
    title: 'Performances',
    desc: 'Optimisations ciblées qui ont rendu le site 80% plus rapide.',
  },
  {
    icon: faChartLine,
    metric: '+60%',
    metricLabel: 'de productivité',
    title: 'Productivité équipe',
    desc: 'Gains de productivité pour l’équipe grâce aux outils et processus mis en place.',
  },
  {
    icon: faServer,
    metric: '2',
    metricLabel: 'environnements',
    title: 'Prod & Dev',
    desc: 'Création des environnements de production et développement : aucun ne préexistait.',
  },
  {
    icon: faGitlab,
    title: 'CI/CD GitLab',
    desc: 'Mise en place des pipelines GitLab CI/CD, inexistants avant mon arrivée. Régression significativement réduite.',
  },
  {
    icon: faShieldHalved,
    title: 'SonarQube Cloud',
    desc: 'Déploiement de SonarQube Cloud pour garantir la qualité du code en continu.',
  },
  {
    icon: faBug,
    title: 'OWASP ZAP',
    desc: 'Intégration d’OWASP ZAP pour réaliser des tests de sécurité automatisés.',
  },
  {
    icon: faPalette,
    title: 'Refonte visuelle',
    desc: 'Intégration complète du nouveau design : refonte totale de l’interface du site.',
  },
  {
    icon: faCode,
    title: 'Nouvelles fonctionnalités',
    desc: 'Développement continu de features selon les besoins métier, seul sur le projet.',
  },
]

interface RealizationsProps {
  subtitle?: string
  /** Garde le titre pour les lecteurs d'écran seulement */
  hideSubtitle?: boolean
  items?: Realization[]
  /** stack : chiffres en ligne puis liste ; split : chiffres à gauche, liste à droite */
  layout?: 'stack' | 'split'
}

function Realizations({
  subtitle = 'Mes réalisations',
  hideSubtitle = false,
  items = defaultItems,
  layout = 'stack',
}: RealizationsProps) {
  const figures = items.filter((i) => i.metric)
  const others = items.filter((i) => !i.metric)

  return (
    <div className={`realizations realizations--${layout}`}>
      <h4
        className={hideSubtitle ? 'visually-hidden' : 'realizations__subtitle'}
      >
        {subtitle}
      </h4>

      {figures.length > 0 && (
        <dl className="figures">
          {figures.map((f) => (
            <div key={f.title} className="figure">
              <dt className="figure__value">{f.metric}</dt>
              <dd className="figure__label">
                <strong>{f.metricLabel}</strong>
                <span>{f.desc}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {others.length > 0 && (
        <ul className="real-list">
          {others.map((item) => (
            <li key={item.title} className="real-list__item">
              <FontAwesomeIcon icon={item.icon} className="real-list__icon" />
              <div>
                <h5 className="real-list__title">{item.title}</h5>
                <p className="real-list__desc">{item.desc}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default Realizations
