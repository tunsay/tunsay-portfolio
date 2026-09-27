import { useEffect, useRef, useState } from 'react'
import {
  faEnvelope,
  faPhone,
  faLock,
  faShieldHalved,
  faCircleCheck,
} from '@fortawesome/free-solid-svg-icons'
import { faGithub, faLinkedin } from '@fortawesome/free-brands-svg-icons'
import './Contact.scss'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { Turnstile } from '@marsidev/react-turnstile'

type Step = 'idle' | 'verifying' | 'verified' | 'error'

// Laisse le temps de voir la coche verte de Cloudflare avant d'afficher les coordonnées
const REVEAL_DELAY_MS = 900

function Contact() {
  const [step, setStep] = useState<Step>('idle')
  const revealTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(revealTimer.current), [])
  const email = process.env.REACT_APP_EMAIL
  const phone = process.env.REACT_APP_PHONE

  return (
    <div className="container-contact">
      <h2 id="contact-title" className="section-title">
        <span className="tilt-square" aria-hidden="true" />
        Contact
      </h2>
      <p className="section-lead">
        Un poste en sécurité applicative, en DevSecOps ou en développement full
        stack ? Écrivez-moi.
      </p>

      <div className="protected-zone" aria-live="polite">
        {(step === 'idle' || step === 'error') && (
          <>
            <button
              type="button"
              className="btn btn--accent"
              onClick={() => setStep('verifying')}
            >
              <FontAwesomeIcon icon={faLock} />
              Afficher mes coordonnées
            </button>
            <p className="protected-note">
              {step === 'error'
                ? 'La vérification a échoué. Réessayez.'
                : 'Coordonnées protégées contre le scraping par Cloudflare Turnstile.'}
            </p>
          </>
        )}

        {step === 'verifying' && (
          <>
            <p className="protected-note protected-note--active">
              <FontAwesomeIcon icon={faShieldHalved} />
              Vérification anti-robot en cours
            </p>
            {/* Le widget n'est monté qu'au clic : le défi démarre à ce moment-là */}
            <Turnstile
              siteKey={process.env.REACT_APP_TURNSTILE_SITE_KEY || ''}
              onSuccess={() => {
                revealTimer.current = setTimeout(
                  () => setStep('verified'),
                  REVEAL_DELAY_MS
                )
              }}
              onError={() => setStep('error')}
              onExpire={() => setStep('idle')}
              options={{ theme: 'dark', language: 'fr' }}
            />
          </>
        )}

        {step === 'verified' && (
          <div className="contact-details">
            <p className="protected-badge">
              <FontAwesomeIcon icon={faCircleCheck} />
              Vérifié par Cloudflare Turnstile
            </p>
            <a className="mail" href={`mailto:${email}`}>
              <FontAwesomeIcon icon={faEnvelope} className="icon-mail" />
              <span>{email}</span>
            </a>
            {phone && (
              <a className="num" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
                <FontAwesomeIcon icon={faPhone} className="icon-mail" />
                <span>{phone}</span>
              </a>
            )}
          </div>
        )}
      </div>

      <div className="contact-links">
        <a
          className="btn"
          href="https://www.linkedin.com/in/tuna-saygili/"
          target="_blank"
          rel="noopener noreferrer"
        >
          <FontAwesomeIcon icon={faLinkedin} />
          LinkedIn
        </a>
        <a
          className="btn"
          href="https://github.com/tunsay"
          target="_blank"
          rel="noopener noreferrer"
        >
          <FontAwesomeIcon icon={faGithub} />
          GitHub
        </a>
      </div>
    </div>
  )
}

export default Contact
