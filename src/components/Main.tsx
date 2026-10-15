import About from './About'
import Contact from './Contact'
import Home from './Home'
import Project from './Project'
import Skills from './Skills'
import { useMode } from './ModeContext'
import './Main.scss'
// import ParralaxSoccer from './ParralaxSoccer'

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
        {/* La partie loisirs n'a pour l'instant que l'écran d'accueil : le reste
            est propre à la partie job */}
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
