import WorkflowDiagram from './WorkflowDiagram'
import './About.scss'

const timeline = [
  {
    years: 'Depuis 2024',
    title: 'Expert sécurité applicative & développeur full stack',
    place: 'Sinéliance · alternance puis CDI',
  },
  {
    years: '2024 – 2026',
    title: 'Expert en sécurité des développements informatiques',
    place: 'LiveCampus · Bac+5, RNCP niveau 7',
  },
  {
    years: '2019 – 2020',
    title: 'Licence Pro Web & Applications Mobiles',
    place: 'CY Cergy Paris Université',
  },
]

function About() {
  return (
    <div className="about-wrap">
      <h2 id="about-title" className="section-title">
        <span className="tilt-square" aria-hidden="true" />À propos
      </h2>

      <div className="about-grid">
        <div className="about-intro">
          <p>
            Expert en cybersécurité, je sécurise, j’audite et j’analyse les
            systèmes avec une approche concrète et orientée résultats. Je
            maîtrise les audits applicatifs, l’OWASP, les tests de sécurité, la
            gestion des risques et les fondamentaux techniques (réseau, crypto,
            identité, TLS…).
          </p>
          <p>
            Je suis animé par une veille constante, une vraie exigence technique
            et l’envie de renforcer la sécurité des organisations.
          </p>
        </div>

        <ol className="timeline" aria-label="Parcours">
          {timeline.map((item) => (
            <li key={item.title} className="timeline__item">
              <span className="timeline__marker" aria-hidden="true" />
              <span className="timeline__years">{item.years}</span>
              <span className="timeline__title">{item.title}</span>
              <span className="timeline__place">{item.place}</span>
            </li>
          ))}
        </ol>
      </div>

      <WorkflowDiagram />
    </div>
  )
}

export default About
