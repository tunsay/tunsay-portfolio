import './Project.scss'
import { ReactNode } from 'react'
import { Parallax } from 'react-scroll-parallax'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faGithub } from '@fortawesome/free-brands-svg-icons'
import {
  faShieldHalved,
  faMagnifyingGlass,
  faCode,
  faCubes,
  faLock,
  faBoxArchive,
  faArrowUpRightFromSquare,
} from '@fortawesome/free-solid-svg-icons'
import sinelianceLogo from '../assets/Sineliance.svg'
import WorkflowDiagram, { WorkflowStep } from './WorkflowDiagram'
import Realizations, { Realization } from './Realizations'
import SoundRandomizerDemo from './SoundRandomizerDemo'
import ProjectTeaser from './ProjectTeaser'

interface ProjectItemProps {
  mockUpImage?: string
  mockUpComponent?: ReactNode
  logoImage?: string
  logoComponent?: ReactNode
  description: string
  urlGit?: string
  urlGhPages?: string
  urlGhPages2?: string
  children?: ReactNode
}

function ProjectItem({
  mockUpImage,
  mockUpComponent,
  logoImage,
  logoComponent,
  description,
  urlGit,
  urlGhPages,
  urlGhPages2,
  children,
}: ProjectItemProps) {
  const hasLeft = !!mockUpImage || !!mockUpComponent

  return (
    <div className={`project-item ${hasLeft ? '' : 'project-item--centered'}`}>
      {hasLeft &&
        (mockUpComponent ? (
          <div className="left">{mockUpComponent}</div>
        ) : (
          <Parallax speed={5} scale={[0.9, 1.2]}>
            <div className="left">
              <img src={mockUpImage} alt="" />
            </div>
          </Parallax>
        ))}

      <div className="right">
        {(logoComponent || logoImage) && (
          <div className="logo">
            {logoComponent ? (
              <Parallax
                translateY={['-20px', '10px']}
                opacity={[0.4, 1]}
                easing="easeOutQuad"
              >
                {logoComponent}
              </Parallax>
            ) : (
              logoImage && (
                <Parallax
                  translateY={['-20px', '10px']}
                  opacity={[0.4, 1]}
                  easing="easeOutQuad"
                >
                  <img src={logoImage} alt="" />
                </Parallax>
              )
            )}
          </div>
        )}

        <p className="desc">{description}</p>

        {children}

        <div className="link-row">
          {urlGit && (
            <a
              className="btn"
              href={urlGit}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FontAwesomeIcon icon={faGithub} />
              Voir le repo
            </a>
          )}
          {urlGhPages && (
            <a
              className="btn"
              href={urlGhPages}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
              Visiter le site
            </a>
          )}
          {urlGhPages2 && (
            <a
              className="btn"
              href={urlGhPages2}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
              Voir projet 2
            </a>
          )}
        </div>
      </div>
    </div>
  )
}

/** Un projet = un écran du défilement plein écran */
function ProjectScreen({
  kicker,
  title,
  titleImage,
  plain = false,
  children,
}: {
  kicker: string
  title: string
  titleImage?: string
  /** Sans bordure ni ombre au survol */
  plain?: boolean
  children: ReactNode
}) {
  return (
    <div className="project-screen snap-screen">
      <div className={`project-block${plain ? ' project-block--plain' : ''}`}>
        <h3 className="project-section-label">
          <span>
            <span className="tilt-square" aria-hidden="true" />
            {kicker}
          </span>
          {titleImage ? (
            <img
              className="project-section-label__logo"
              src={titleImage}
              alt={title}
            />
          ) : (
            title
          )}
        </h3>
        {children}
      </div>
    </div>
  )
}

const ssfItems: Realization[] = [
  {
    icon: faMagnifyingGlass,
    metric: '46',
    metricLabel: 'CVE détectées',
    title: 'Scan d’images Trivy',
    desc: 'Remontées par Trivy sur les images de base.',
  },
  {
    icon: faCode,
    metric: '19',
    metricLabel: 'détections Semgrep',
    title: 'SAST Semgrep',
    desc: 'Remontées par l’analyse statique sur la CI elle-même.',
  },
  {
    icon: faShieldHalved,
    title: 'Image durcie',
    desc: 'pip retiré de l’image finale pour réduire la surface d’attaque.',
  },
  {
    icon: faCubes,
    title: 'Infra as Code',
    desc: 'Terraform provisionne un cluster Kubernetes local (kind), état stocké dans Kubernetes.',
  },
  {
    icon: faLock,
    title: 'Pod Security Standards',
    desc: 'Namespaces Kubernetes configurés en mode « restricted ».',
  },
  {
    icon: faBoxArchive,
    title: 'Registry GHCR',
    desc: 'Images publiées sur GitHub Container Registry, image du nœud épinglée par digest.',
  },
]

const ssfSteps: WorkflowStep[] = [
  {
    icon: <span className="step-emoji">💻</span>,
    label: 'Code',
    desc: 'React · FastAPI',
  },
  {
    icon: <span className="step-emoji">🔍</span>,
    label: 'SAST',
    desc: 'Semgrep',
  },
  {
    icon: <span className="step-emoji">🐳</span>,
    label: 'Build',
    desc: 'Image Docker',
  },
  {
    icon: <span className="step-emoji">🛡️</span>,
    label: 'Scan',
    desc: 'Trivy',
  },
  {
    icon: <span className="step-emoji">📦</span>,
    label: 'Registry',
    desc: 'GHCR',
  },
  {
    icon: <span className="step-emoji">☸️</span>,
    label: 'Deploy',
    desc: 'Terraform → kind',
  },
]

const appsecItems: Realization[] = [
  {
    icon: faMagnifyingGlass,
    metric: '12',
    metricLabel: 'failles corrigées',
    title: 'OWASP Top 10 (2025)',
    desc: 'Exploitées puis corrigées, sur 8 catégories.',
  },
  {
    icon: faCode,
    metric: '14',
    metricLabel: 'tests de sécurité',
    title: 'Non-régression',
    desc: 'Une faille réintroduite casse le pipeline.',
  },
  {
    icon: faBoxArchive,
    title: 'Dépendances : 25 CVE → 0',
    desc: 'pip-audit, priorisation CVSS / EPSS / KEV.',
  },
  {
    icon: faShieldHalved,
    title: 'Threat model STRIDE',
    desc: '9 menaces reliées à leurs mitigations.',
  },
  {
    icon: faLock,
    title: 'Security gates',
    desc: 'Bloque l’actionnable, avertit sur l’incorrigeable.',
  },
  {
    icon: faCubes,
    title: 'Image durcie',
    desc: 'Non-root, Gunicorn, base épinglée par digest.',
  },
]

const appsecSteps: WorkflowStep[] = [
  {
    icon: <span className="step-emoji">🔑</span>,
    label: 'Secrets',
    desc: 'Gitleaks',
  },
  {
    icon: <span className="step-emoji">🔍</span>,
    label: 'SAST',
    desc: 'Semgrep',
  },
  {
    icon: <span className="step-emoji">📦</span>,
    label: 'SCA',
    desc: 'pip-audit',
  },
  {
    icon: <span className="step-emoji">🧪</span>,
    label: 'Tests',
    desc: 'pytest',
  },
  {
    icon: <span className="step-emoji">🛡️</span>,
    label: 'Image',
    desc: 'Trivy',
  },
  {
    icon: <span className="step-emoji">🕷️</span>,
    label: 'DAST',
    desc: 'OWASP ZAP',
  },
]

function Project() {
  return (
    <div className="container-project">
      <h2 id="projects-title" className="visually-hidden">
        Projets
      </h2>

      <ProjectScreen
        kicker="Emploi actuel"
        title="Sinéliance"
        titleImage={sinelianceLogo}
        plain
      >
        <ProjectTeaser>
          <ProjectItem
            description="Sinéliance accompagne les entreprises dans la préservation et la transmission de leurs savoir-faire critiques. Le site vitrine présente les différentes offres et expertises pour éviter la perte de compétences et optimiser la gestion des connaissances."
            urlGhPages="https://www.sineliance.fr"
          >
            <Realizations subtitle="Mes réalisations" hideSubtitle />
          </ProjectItem>
        </ProjectTeaser>
      </ProjectScreen>

      <ProjectScreen kicker="Projet personnel" title="Secure Software Factory">
        <ProjectItem
          description="Une usine logicielle sécurisée de bout en bout, 100 % locale. L'application est volontairement simple : tout l'effort porte sur la chaîne de sécurité, du commit au cluster Kubernetes."
          urlGit="https://github.com/tunsay/secure-software-factory"
        >
          <Realizations
            subtitle="Ce que la chaîne a trouvé et durci"
            items={ssfItems}
            layout="split"
            hideSubtitle
          />
          <WorkflowDiagram title="Ma chaîne DevSecOps" steps={ssfSteps} />
        </ProjectItem>
      </ProjectScreen>

      <ProjectScreen kicker="Projet personnel" title="AppSec Lab">
        <ProjectItem
          description="Un lab de sécurité applicative de bout en bout : une application Flask volontairement vulnérable, modélisée, exploitée, corrigée puis protégée par un pipeline DevSecOps et des tests de non-régression."
          urlGit="https://github.com/tunsay/appsec-lab"
        >
          <Realizations
            subtitle="Ce que le lab a démontré"
            items={appsecItems}
            layout="split"
            hideSubtitle
          />
          <WorkflowDiagram title="Mon pipeline DevSecOps" steps={appsecSteps} />
        </ProjectItem>
      </ProjectScreen>

      <ProjectScreen kicker="Projet personnel" title="Sound Randomizer">
        <ProjectItem
          mockUpComponent={<SoundRandomizerDemo />}
          description="Sélectionnez un dossier contenant des fichiers MP3 et le programme lancera automatiquement les pistes audio de façon aléatoire, dans un intervalle de temps configurable. Un projet personnel né d'un besoin réel."
          urlGit="https://github.com/tunsay/Sound_Randomizer"
          urlGhPages="https://tunsay.github.io/Sound_Randomizer/"
        />
      </ProjectScreen>
    </div>
  )
}

export default Project
