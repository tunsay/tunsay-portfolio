import { lazy, Suspense } from 'react'
import About from './About'
import Contact from './Contact'
import Home from './Home'
import Project from './Project'
import SectionBoundary from './SectionBoundary'
import Skills from './Skills'
import { useMode } from './ModeContext'
import './Main.scss'
// import ParralaxSoccer from './ParralaxSoccer'

// Partie loisirs (en cours) : chargée à part, les visiteurs côté job n'en paient pas le poids
const FavoriteGames = lazy(() => import('./FavoriteGames'))
const PianoBlock = lazy(() => import('./PianoBlock'))
const SheepBlock = lazy(() => import('./SheepBlock'))

function Main() {
  const { mode } = useMode()

  return (
    <>
      <main className="main">
        <div className="area" aria-hidden="true">
          <ul className="circles">
            <li></li>
            <li></li>
            <li></li>
            <li></li>
            <li></li>
            <li></li>
            <li></li>
            <li></li>
            <li></li>
            <li></li>
          </ul>
        </div>
        {/* Sections : chaque écran s'accroche au défilement (voir .snap-screen) */}
        <section className="home" id="home">
          <Home />
        </section>
        {/* Partie loisirs : l'accueil, le top 10 des jeux, le piano puis l'énigme. Le reste est propre à la partie job */}
        {mode === 'hobby' && (
          <>
            <SectionBoundary>
              <Suspense fallback={null}>
                <FavoriteGames />
              </Suspense>
            </SectionBoundary>
            <SectionBoundary>
              <Suspense fallback={null}>
                <PianoBlock />
              </Suspense>
            </SectionBoundary>
            <SectionBoundary>
              <Suspense fallback={null}>
                <SheepBlock />
              </Suspense>
            </SectionBoundary>
          </>
        )}
        {mode === 'job' && (
          <>
            <section
              className="about snap-screen"
              id="about"
              aria-labelledby="about-title"
            >
              <About />
            </section>
            <section
              className="skills snap-screen"
              id="skills"
              aria-labelledby="skills-title"
            >
              <Skills />
            </section>
            {/* Projets : un écran par projet, gérés dans Project */}
            <section
              className="projects"
              id="projects"
              aria-labelledby="projects-title"
            >
              <Project />
            </section>
            {/* <ParralaxSoccer /> */}
            <section
              className="contact snap-screen"
              id="contact"
              aria-labelledby="contact-title"
            >
              <Contact />
            </section>
          </>
        )}
      </main>
    </>
  )
}

export default Main
