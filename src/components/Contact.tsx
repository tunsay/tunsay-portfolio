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
import { Turnstile, TurnstileInstance } from '@marsidev/react-turnstile'

type Step = 'idle' | 'verifying' | 'loading' | 'verified'

interface ContactDetails {
  email: string
  phone?: string
}

// Laisse le temps de voir la coche verte de Cloudflare avant d'afficher les coordonnées
const REVEAL_DELAY_MS = 900

function Contact() {
  const [step, setStep] = useState<Step>('idle')
  // code d'erreur Cloudflare du dernier échec (le widget reste affiché et retente tout seul)
  const [failure, setFailure] = useState<string | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [contact, setContact] = useState<ContactDetails | null>(null)
  const turnstile = useRef<TurnstileInstance>()
  const revealTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(revealTimer.current), [])

  const contactApiUrl =
    import.meta.env.VITE_CONTACT_API_URL ||
    import.meta.env.REACT_APP_CONTACT_API_URL
  const turnstileSiteKey =
    import.meta.env.VITE_TURNSTILE_SITE_KEY ||
    import.meta.env.REACT_APP_TURNSTILE_SITE_KEY ||
    ''

  const fetchContact = async (token: string) => {
    if (!contactApiUrl) {
      setApiError('Service de contact non configuré.')
      setStep('verifying')
      return
    }

    setApiError(null)
    setStep('loading')
    try {
      const response = await fetch(contactApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = (await response.json()) as ContactDetails
      if (!data.email) {
        throw new Error('Réponse invalide')
      }
      setContact(data)
      setStep('verified')
    } catch {
      setApiError('Impossible de récupérer les coordonnées. Veuillez réessayer.')
      setStep('verifying')
    }
  }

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
        {step === 'idle' && (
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
              Coordonnées protégées côté serveur par Cloudflare Turnstile.
            </p>
          </>
        )}

        {(step === 'verifying' || step === 'loading') && (
          <>
            <p className="protected-note protected-note--active">
              <FontAwesomeIcon icon={faShieldHalved} />
              {step === 'loading'
                ? 'Vérification côté serveur en cours…'
                : apiError
                  ? apiError
                  : failure
                    ? `La vérification a échoué (code ${failure}), Cloudflare réessaie…`
                    : 'Vérification anti-robot en cours'}
            </p>
            {/* Le widget n'est monté qu'au clic : le défi démarre à ce moment-là. En cas
                d'échec, il reste en place : Cloudflare relance lui-même le défi (le démonter
                coupait cette relance, et l'échec devenait définitif). */}
            <Turnstile
              ref={turnstile}
              siteKey={turnstileSiteKey}
              onSuccess={(token) => {
                setFailure(null)
                setApiError(null)
                revealTimer.current = setTimeout(
                  () => void fetchContact(token),
                  REVEAL_DELAY_MS
                )
              }}
              onError={(code) => setFailure(code || 'inconnu')}
              onExpire={() => turnstile.current?.reset()}
              options={{
                theme: 'dark',
                language: 'fr',
                retry: 'auto',
                retryInterval: 2500,
              }}
            />
            {(failure || apiError) && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setFailure(null)
                  setApiError(null)
                  turnstile.current?.reset()
                }}
              >
                Réessayer
              </button>
            )}
          </>
        )}

        {step === 'verified' && contact && (
          <div className="contact-details">
            <p className="protected-badge">
              <FontAwesomeIcon icon={faCircleCheck} />
              Vérifié par Cloudflare Turnstile
            </p>
            <a className="mail" href={`mailto:${contact.email}`}>
              <FontAwesomeIcon icon={faEnvelope} className="icon-mail" />
              <span>{contact.email}</span>
            </a>
            {contact.phone && (
              <a
                className="num"
                href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
              >
                <FontAwesomeIcon icon={faPhone} className="icon-mail" />
                <span>{contact.phone}</span>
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
