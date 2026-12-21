import './Home.scss'
import { Parallax } from 'react-scroll-parallax'
import { ReactNode, useEffect, useRef, useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faGithub, faLinkedin } from '@fortawesome/free-brands-svg-icons'
import {
  faDownload,
  faXmark,
  faFilePdf,
  faMagnifyingGlassPlus,
  faMagnifyingGlassMinus,
} from '@fortawesome/free-solid-svg-icons'
import { Mode, useMode } from './ModeContext'
import { useSecretClicks } from './useSecretClicks'
import { HERO, MARQUEE_REPEAT, MODES } from './heroContent'

/** Texte du bandeau défilant : la suite de mots répétée, avec une espace insécable de fin */
const MARQUEE_TEXT = Object.fromEntries(
  MODES.map((m) => [
    m,
    `${Array(MARQUEE_REPEAT).fill(HERO[m].marquee).join(' ')}  `,
  ])
) as Record<Mode, string>

/**
 * Bloc de texte d'un mode. Les blocs de tous les modes sont empilés dans la
 * même case (.hero-stack) : celui qui n'est pas actif s'efface en fondu et
 * celui du nouveau mode apparaît à sa place, la mise en page ne bouge pas.
 */
function HeroCopy({
  mode,
  active,
  children,
}: {
  mode: Mode
  active: boolean
  children?: ReactNode
}) {
  const content = HERO[mode]
  return (
    <div
      className={`hero-copy hero-copy--${mode}${active ? ' is-active' : ''}`}
      aria-hidden={active ? undefined : true}
    >
      <h1 className="hero-name">{content.name}</h1>
      <p className="hero-role">
        <span className="tilt-square" aria-hidden="true" />
        {content.role}
      </p>
      <p className="hero-pitch">{content.pitch}</p>
      {children}
    </div>
  )
}

function Home() {
  const { mode, target, setMode } = useMode()
  const profilRef = useRef<HTMLDivElement>(null)
  const [isParallaxVisible, setIsParallaxVisible] = useState(true)

  // WIP partie loisirs : le switch est masqué, on bascule entre job et loisirs
  // en cliquant 5 fois de suite sur l'avatar (geste secret, sans aucun indice visuel).
  useSecretClicks(profilRef, () => setMode(target === 'hobby' ? 'job' : 'hobby'))
  const [cvModalOpen, setCvModalOpen] = useState(false)
  const [pdfZoom, setPdfZoom] = useState(1)

  useEffect(() => {
    const handleResize = () => setIsParallaxVisible(window.innerWidth > 1024)
    window.addEventListener('resize', handleResize)
    handleResize()
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    if (!cvModalOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCvModalOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [cvModalOpen])

  return (
    <>
      <div className="home-container">
        <div className="home-left">
          <div className="home-left-infos">
            {/* Le bouton CV reste en place côté loisirs (invisible) : l'avatar ne bouge pas */}
            <button
              type="button"
              className={`cv${mode === 'hobby' ? ' cv--away' : ''}`}
              onClick={() => setCvModalOpen(true)}
              aria-label="Voir mon CV"
            >
              <span className="cv__link">CV</span>
            </button>
            <div
              className="profil"
              ref={profilRef}
              role="img"
              aria-label="Portrait de Tuna Saygili"
            >
              {/* Flip : deux faces de même taille, seule la tenue change */}
              <div
                className={`profil__flip${mode === 'hobby' ? ' is-flipped' : ''}`}
                aria-hidden="true"
              >
                <span className="profil__face profil__face--job" />
                <span className="profil__face profil__face--hobby" />
              </div>
            </div>
          </div>
        </div>
        <div className="home-right">
          <Parallax
            speed={5}
            translateY={isParallaxVisible ? ['-100px', '100px'] : [0, 0]}
          >
            {MODES.map((m) => (
              <span
                key={m}
                className={`about-absolute${m === mode ? ' is-active' : ''}`}
                aria-hidden="true"
              >
                {HERO[m].watermark}
              </span>
            ))}
            <div className="hero-stack">
              <HeroCopy mode="job" active={mode === 'job'}>
                <div className="hero-actions">
                  <a className="btn btn--accent" href="#projects">
                    Voir mes projets
                  </a>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setCvModalOpen(true)}
                  >
                    <FontAwesomeIcon icon={faFilePdf} />
                    Mon CV
                  </button>
                </div>
                <div className="social">
                  <div className="social-circle">
                    <a
                      href="https://github.com/tunsay"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="my-social"
                    >
                      Allez sur ma page Github
                    </a>
                    <div className="circle">
                      <FontAwesomeIcon icon={faGithub} className="custom-icon" />
                    </div>
                  </div>
                  <div className="social-circle">
                    <a
                      href="https://www.linkedin.com/in/tuna-saygili/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="my-social"
                    >
                      Allez voir mon profil Linkedin
                    </a>
                    <div className="circle">
                      <FontAwesomeIcon
                        icon={faLinkedin}
                        className="custom-icon"
                      />
                    </div>
                  </div>
                </div>
              </HeroCopy>
              {/* Côté loisirs : ni boutons, ni réseaux, seulement le texte */}
              <HeroCopy mode="hobby" active={mode === 'hobby'} />
            </div>
          </Parallax>
        </div>
        {MODES.map((m) => (
          <p
            key={m}
            className={`marquee${m === mode ? ' is-active' : ''}`}
            aria-hidden="true"
          >
            <span>{MARQUEE_TEXT[m]}</span>
          </p>
        ))}
      </div>
      {cvModalOpen && (
        <dialog
          className="cv-modal-overlay"
          open
          aria-label="Télécharger mon CV"
        >
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
          <div
            className="cv-modal-backdrop"
            onClick={() => setCvModalOpen(false)}
          />
          <div className="cv-modal">
            <button
              type="button"
              className="cv-modal__close"
              aria-label="Fermer"
              onClick={() => setCvModalOpen(false)}
            >
              <FontAwesomeIcon icon={faXmark} />
            </button>
            <h2 className="cv-modal__title">
              <FontAwesomeIcon
                icon={faFilePdf}
                className="cv-modal__title-icon"
              />
              Mon CV
            </h2>
            <div className="cv-modal__zoom-bar">
              <button
                type="button"
                className="cv-modal__zoom-btn"
                aria-label="Dézoomer"
                onClick={() =>
                  setPdfZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))
                }
              >
                <FontAwesomeIcon icon={faMagnifyingGlassMinus} />
              </button>
              <span className="cv-modal__zoom-level">
                {Math.round(pdfZoom * 100)}%
              </span>
              <button
                type="button"
                className="cv-modal__zoom-btn"
                aria-label="Zoomer"
                onClick={() =>
                  setPdfZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))
                }
              >
                <FontAwesomeIcon icon={faMagnifyingGlassPlus} />
              </button>
            </div>
            <div className="cv-modal__preview-wrap">
              <iframe
                className="cv-modal__preview"
                src={`${import.meta.env.BASE_URL}cv-tuna-saygili.pdf`}
                title="Aperçu du CV"
                style={{
                  width: `${100 * pdfZoom}%`,
                  height: `${Math.max(65, 65 * pdfZoom)}vh`,
                }}
              />
            </div>
            <a
              className="cv-modal__download"
              href={`${import.meta.env.BASE_URL}cv-tuna-saygili.pdf`}
              download="cv-tuna-saygili.pdf"
            >
              <FontAwesomeIcon icon={faDownload} />
              Télécharger le CV
            </a>
          </div>
        </dialog>
      )}
    </>
  )
}

export default Home
