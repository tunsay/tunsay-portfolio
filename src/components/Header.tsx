import { useEffect, useRef, useState } from 'react'
import { useMode } from './ModeContext'
// WIP partie loisirs : le switch Pro / Loisirs est masqué tant que la page n'est
// pas terminée. Pour le réafficher : décommenter cet import et les deux
// <ModeSwitch /> plus bas (repères « WIP loisirs »).
// import ModeSwitch from './ModeSwitch'
import './Header.scss'

const links = [
  { href: '#about', label: 'À propos' },
  { href: '#skills', label: 'Compétences' },
  { href: '#projects', label: 'Projets' },
  { href: '#contact', label: 'Contact' },
]

function Header() {
  const { mode } = useMode()
  const [scrolled, setScrolled] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const lastScroll = useRef(0)

  useEffect(() => {
    const onScroll = () => {
      const current = window.scrollY
      const prev = lastScroll.current

      if (current < 80) {
        setScrolled(false)
        setHidden(false)
      } else if (current > prev + 5) {
        setScrolled(true)
        setHidden(true)
      } else if (current < prev - 5) {
        setScrolled(true)
        setHidden(false)
      }

      lastScroll.current = current
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Le menu mobile n'existe que côté job : on le ferme si le mode change
  useEffect(() => {
    setMobileOpen(false)
  }, [mode])

  // Section visible à l'écran → lien actif dans la navigation.
  // Les sections n'existent que côté job : on observe à nouveau à chaque retour.
  useEffect(() => {
    if (mode !== 'job') return
    if (window.scrollY < 200) setActive(null)
    const sections = links
      .map((l) => document.querySelector<HTMLElement>(l.href))
      .filter((el): el is HTMLElement => el !== null)
    if (!sections.length || !('IntersectionObserver' in window)) return

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(`#${entry.target.id}`)
        })
      },
      { rootMargin: '-45% 0px -50% 0px' }
    )
    sections.forEach((el) => observer.observe(el))

    const onTop = () => {
      if (window.scrollY < 200) setActive(null)
    }
    window.addEventListener('scroll', onTop, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onTop)
    }
  }, [mode])

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [mobileOpen])

  const headerClass = [
    'header',
    scrolled ? 'header--scrolled' : '',
    hidden ? 'header--hidden' : '',
    mode === 'hobby' ? 'header--hobby' : '',
  ].join(' ')

  return (
    <>
      {/* WIP loisirs : <ModeSwitch variant="corner" hidden={hidden} /> */}

      <header className={headerClass}>
        {/* Pas de nom : une fois la page défilée, un rond avec une flèche pour remonter */}
        {scrolled && (
          <a href="#home" className="header__top" aria-label="Remonter en haut de la page">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
              <path
                d="M12 19V5M5 12l7-7 7 7"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        )}

        <nav className="header__nav">
          {links.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className={active === l.href ? 'is-active' : undefined}
              aria-current={active === l.href ? 'true' : undefined}
            >
              {l.label}
            </a>
          ))}
        </nav>

        {/* WIP loisirs : <ModeSwitch variant="inline" /> */}

        <button
          className={`header__burger ${mobileOpen ? 'is-open' : ''}`}
          onClick={() => setMobileOpen((o) => !o)}
          aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
          aria-expanded={mobileOpen}
        >
          <span />
          <span />
          <span />
        </button>
      </header>

      <div
        className={`mobile-menu ${mobileOpen ? 'is-open' : ''}`}
        onClick={() => setMobileOpen(false)}
      >
        <nav onClick={(e) => e.stopPropagation()}>
          {links.map((l, i) => (
            <a
              key={l.href}
              href={l.href}
              style={{ transitionDelay: mobileOpen ? `${i * 60}ms` : '0ms' }}
              onClick={() => setMobileOpen(false)}
            >
              {l.label}
            </a>
          ))}
        </nav>
      </div>
    </>
  )
}

export default Header
