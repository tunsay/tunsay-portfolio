import './Skills.scss'
import ExpertiseCards from './ExpertiseCards'
import html5Icon from '../assets/skills/html5.svg'
import sassIcon from '../assets/skills/sass.svg'
import javascriptIcon from '../assets/skills/javascript.svg'
import typescriptIcon from '../assets/skills/typescript.svg'
import reactIcon from '../assets/skills/react.svg'
import phpIcon from '../assets/skills/php.svg'
import symfonyIcon from '../assets/skills/symfony.svg'
import gitIcon from '../assets/skills/git.svg'
import gitlabIcon from '../assets/skills/gitlab.svg'
import mysqlIcon from '../assets/skills/mysql.svg'
import vscodeIcon from '../assets/skills/vscode.svg'
import figmaIcon from '../assets/skills/figma.svg'

const skillGroups = [
  {
    label: 'Développement',
    skills: [
      {
        name: 'HTML5',
        icon: html5Icon,
      },
      {
        name: 'CSS / SCSS',
        icon: sassIcon,
      },
      {
        name: 'JavaScript',
        icon: javascriptIcon,
      },
      {
        name: 'TypeScript',
        icon: typescriptIcon,
      },
      {
        name: 'React',
        icon: reactIcon,
      },
      {
        name: 'PHP',
        icon: phpIcon,
      },
      {
        name: 'Symfony',
        icon: symfonyIcon,
      },
    ],
  },
  {
    label: 'Outils & DevOps',
    skills: [
      {
        name: 'Git',
        icon: gitIcon,
      },
      {
        name: 'GitLab CI/CD',
        icon: gitlabIcon,
      },
      {
        name: 'MySQL',
        icon: mysqlIcon,
      },
      {
        name: 'SonarQube',
        icon: null,
        customIcon: (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M20 17.5C20 17.5 14 15 14 8"
              stroke="#CB3032"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M4 17.5C4 17.5 10 15 10 8"
              stroke="#CB3032"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M4 6.5C4 6.5 10 9 10 16"
              stroke="#4E9BCD"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M20 6.5C20 6.5 14 9 14 16"
              stroke="#4E9BCD"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        ),
      },
      {
        name: 'VSCode',
        icon: vscodeIcon,
      },
    ],
  },
  {
    label: 'Design & Organisation',
    skills: [
      {
        name: 'Figma',
        icon: figmaIcon,
      },
      {
        name: 'Notion',
        icon: null,
        customIcon: (
          <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
            <rect width="100" height="100" rx="18" fill="#fff" />
            <text
              x="50"
              y="70"
              textAnchor="middle"
              fontSize="58"
              fontWeight="bold"
              fontFamily="Georgia, serif"
              fill="#000"
            >
              N
            </text>
          </svg>
        ),
      },
    ],
  },
]

function Skills() {
  return (
    <div className="container-skills">
      <h2 id="skills-title" className="section-title">
        <span className="tilt-square" aria-hidden="true" />
        Compétences
      </h2>
      <ExpertiseCards />
      <div className="skills-groups">
        {skillGroups.map((group) => (
          <div key={group.label} className="skills-group">
            <h3 className="skills-group__label">{group.label}</h3>
            <ul className="skills-grid">
              {group.skills.map((skill) => (
                <li key={skill.name} className="skill-badge">
                  <span className="skill-badge__icon" aria-hidden="true">
                    {skill.customIcon ?? (
                      <img src={skill.icon!} alt="" loading="lazy" />
                    )}
                  </span>
                  <span className="skill-badge__name">{skill.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

export default Skills
