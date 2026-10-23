import { CSSProperties, useCallback, useEffect, useRef, useState, KeyboardEvent } from 'react'
import { Parallax, ParallaxProvider } from 'react-scroll-parallax'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons'
import { games, IGDB_CREDIT } from '../data/games.generated'
import { loved } from '../data/gamesLoved'
import { useScreenFocus } from './useScreenFocus'
import './FavoriteGames.scss'

/**
 * Mes jeux préférés : un écran par jeu, défilement horizontal du n° 10 au n° 1.
 * Données et images : IGDB (voir scripts/fetch-games.mjs). Rien n'est appelé à l'exécution.
 */

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Fraction de la largeur à glisser pour passer à la diapositive voisine */
const DRAG_THRESHOLD = 0.12

/**
 * Parallaxe horizontal : décalage de chaque couche pendant qu'une diapositive traverse l'écran
 * (0 quand elle est bien centrée). Le fond bouge le moins, le fondu en diagonale un peu plus,
 * les textes le plus : ils paraissent devant. Aucun débordement nécessaire : le vide laissé par une
 * couche décalée est toujours du côté de la diapositive qui n'est pas visible.
 */
const LAYER: Record<'media' | 'shade' | 'text', [string, string]> = {
  media: ['-20vw', '20vw'],
  shade: ['-11vw', '11vw'],
  text: ['22vw', '-22vw'],
}

/**
 * Numéro de diapositive toujours valide. Quand la piste n'a plus de largeur (affichage qui
 * change, section masquée), scrollLeft / clientWidth vaut NaN : sans cette borne,
 * games[NaN] est undefined et toute la page plante.
 */
const clampIndex = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(games.length - 1, Math.round(n))) : 0)

function FavoriteGames() {
  const trackRef = useRef<HTMLDivElement | null>(null)
  // la piste sert aussi de conteneur de défilement au parallaxe (horizontal)
  const [trackEl, setTrackEl] = useState<HTMLDivElement | null>(null)
  // largeur d'une diapositive : le parallaxe est calé sur la position de défilement de chacune
  const [slideW, setSlideW] = useState(0)
  const setTrack = useCallback((el: HTMLDivElement | null) => {
    trackRef.current = el
    setTrackEl(el)
  }, [])
  const [active, setActive] = useState(0)
  // à l'écran, les flèches du clavier font défiler le carrousel sans clic préalable ; hors de l'écran, plus du tout
  useScreenFocus(trackRef)
  // Dernière diapositive visée : deux clics rapides sur « suivant » doivent avancer de deux crans,
  // même si le défilement fluide du premier n'est pas fini (l'état `active` n'est mis à jour
  // qu'à l'image suivante, et seulement une fois la moitié franchie).
  const aim = useRef({ index: 0, at: 0 })

  const goTo = useCallback((index: number) => {
    const track = trackRef.current
    if (!track) return
    const i = clampIndex(index)
    aim.current = { index: i, at: performance.now() }
    track.scrollTo({
      left: i * track.clientWidth,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }, [])

  /** Avance ou recule d'un cran, à partir de la diapositive visée, ou de la position réelle */
  const step = useCallback(
    (delta: number) => {
      const track = trackRef.current
      if (!track) return
      const inFlight = performance.now() - aim.current.at < 900
      const from = inFlight ? aim.current.index : clampIndex(track.scrollLeft / track.clientWidth)
      goTo(from + delta)
    },
    [goTo]
  )

  // diapositive affichée : suit le défilement, et se remet d'équerre quand la largeur change
  // (passage téléphone ↔ ordinateur) même si aucun défilement n'a lieu
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let frame = 0
    const sync = () => {
      setSlideW((w) => (w === track.clientWidth ? w : track.clientWidth))
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // piste sans largeur (section masquée, changement d'affichage) : on garde la diapositive actuelle
        if (!track.clientWidth) return
        setActive(clampIndex(track.scrollLeft / track.clientWidth))
      })
    }
    track.addEventListener('scroll', sync, { passive: true })
    const resize = new ResizeObserver(sync)
    resize.observe(track)
    return () => {
      cancelAnimationFrame(frame)
      track.removeEventListener('scroll', sync)
      resize.disconnect()
    }
  }, [])

  // glisser à la souris (au doigt, le défilement natif s'en charge). Pendant le glissé
  // l'accroche est coupée, puis on rejoint la diapositive voisine ou celle de départ.
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let pointer: number | null = null
    let startX = 0
    let startLeft = 0
    let dragging = false

    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      pointer = e.pointerId
      startX = e.clientX
      startLeft = track.scrollLeft
      dragging = false
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      const dx = e.clientX - startX
      if (!dragging && Math.abs(dx) > 6) {
        dragging = true
        track.classList.add('is-dragging')
        track.setPointerCapture(e.pointerId)
      }
      if (dragging) track.scrollLeft = startLeft - dx
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      pointer = null
      if (!dragging) return
      const width = track.clientWidth
      const from = clampIndex(startLeft / width)
      const dx = e.clientX - startX
      const target = dx < -DRAG_THRESHOLD * width ? from + 1 : dx > DRAG_THRESHOLD * width ? from - 1 : from
      track.classList.remove('is-dragging')
      track.releasePointerCapture(e.pointerId)
      goTo(target)
      // le clic qui suit un glissé ne doit rien déclencher
      window.setTimeout(() => {
        dragging = false
      }, 0)
    }
    const swallowClick = (e: MouseEvent) => {
      if (dragging) {
        e.preventDefault()
        e.stopPropagation()
      }
    }

    track.addEventListener('pointerdown', down)
    track.addEventListener('pointermove', move)
    track.addEventListener('pointerup', up)
    track.addEventListener('pointercancel', up)
    track.addEventListener('click', swallowClick, true)
    return () => {
      track.removeEventListener('pointerdown', down)
      track.removeEventListener('pointermove', move)
      track.removeEventListener('pointerup', up)
      track.removeEventListener('pointercancel', up)
      track.removeEventListener('click', swallowClick, true)
    }
  }, [goTo])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') step(1)
    else if (e.key === 'ArrowLeft') step(-1)
    else if (e.key === 'Home') goTo(0)
    else if (e.key === 'End') goTo(games.length - 1)
    else return
    e.preventDefault()
  }

  const current = games[clampIndex(active)]
  const reduced = prefersReducedMotion()

  return (
    <ParallaxProvider scrollAxis="horizontal" scrollContainer={trackEl ?? undefined} isDisabled={reduced}>
    <section
      className="games"
      id="jeux"
      aria-labelledby="games-title"
    >
      <h2 id="games-title" className="visually-hidden">
        Mes jeux préférés : le top 10
      </h2>

      <div
        ref={setTrack}
        className="games__track"
        role="region"
        aria-roledescription="carrousel"
        aria-label="Top 10 de mes jeux préférés, du numéro 10 au numéro 1"
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        {games.map((g, i) => {
          const bullets = loved[g.rank] ?? []
          // couches centrées (décalage nul) quand la diapositive i est bien en place : défilement i × largeur
          const range = slideW ? { startScroll: (i - 1) * slideW, endScroll: (i + 1) * slideW } : {}
          const near = i <= active + 1 // la diapositive affichée et la suivante : les autres attendent
          return (
            <div
              key={g.rank}
              className={`game-slide${i === active ? ' is-active' : ''}`}
              data-bg={g.background}
              role="group"
              aria-roledescription="diapositive"
              aria-label={`${i + 1} sur ${games.length} : numéro ${g.rank}, ${g.title}`}
            >
              <Parallax className="game-slide__media" translateX={LAYER.media} {...range} aria-hidden="true">
                {g.background === 'cover' && (
                  <img className="game-slide__img game-slide__img--backdrop" src={g.image.src} alt="" loading={near ? 'eager' : 'lazy'} decoding="async" draggable={false} />
                )}
                <img className="game-slide__img game-slide__img--main" src={g.image.src} alt="" loading={near ? 'eager' : 'lazy'} decoding="async" draggable={false} />
              </Parallax>
              <Parallax className="game-slide__shade" translateX={LAYER.shade} {...range} aria-hidden="true" />

              <div className="game-slide__content">
                <Parallax className="game-slide__intro" translateX={LAYER.text} {...range}>
                  <p className="game-slide__kicker">
                    <span className="tilt-square" aria-hidden="true" />
                    Mes jeux préférés
                  </p>
                  <p className="game-slide__rank" aria-hidden="true">
                    <span className="game-slide__top">Top</span>
                    <span className="game-slide__num">{g.rank}</span>
                  </p>
                  <h3 className="game-slide__title">
                    <span className="visually-hidden">Numéro {g.rank} : </span>
                    {g.title}
                  </h3>
                  <dl className="game-slide__meta">
                    <div>
                      <dt>Plateforme</dt>
                      <dd>{g.platform}</dd>
                    </div>
                    <div>
                      <dt>Année</dt>
                      <dd>{g.year}</dd>
                    </div>
                    <div>
                      <dt>Éditeur</dt>
                      <dd>{g.publisher}</dd>
                    </div>
                    <div className="game-slide__dev">
                      <dt>Développeur</dt>
                      <dd>
                        {g.developerLogo ? (
                          <img
                            className={`game-slide__logo${g.developerLogo.dark ? ' is-dark' : ''}${
                              g.developerLogo.width / g.developerLogo.height < 3 ? ' is-squarish' : ''
                            }`}
                            src={g.developerLogo.src}
                            width={g.developerLogo.width}
                            height={g.developerLogo.height}
                            alt={g.developer}
                            loading={near ? 'eager' : 'lazy'}
                            draggable={false}
                          />
                        ) : (
                          g.developer
                        )}
                      </dd>
                    </div>
                  </dl>
                </Parallax>

                <Parallax className="game-slide__loved" translateX={LAYER.text} {...range}>
                  <h4>
                    <span className="visually-hidden">Ce que j’ai adoré</span>
                    <span aria-hidden="true">+</span>
                  </h4>
                  <ul>
                    {bullets.map((b, n) => (
                      // --i : rang de la ligne, pour les faire arriver l'une après l'autre
                      <li key={n} style={{ '--i': n } as CSSProperties}>
                        {b}
                      </li>
                    ))}
                  </ul>
                </Parallax>
              </div>
            </div>
          )
        })}
      </div>

      <div className="games__controls">
        <button
          type="button"
          className="games__arrow"
          onClick={() => step(-1)}
          disabled={active === 0}
          aria-label="Jeu précédent"
        >
          <FontAwesomeIcon icon={faChevronLeft} />
        </button>
        <button
          type="button"
          className="games__arrow"
          onClick={() => step(1)}
          disabled={active === games.length - 1}
          aria-label="Jeu suivant"
        >
          <FontAwesomeIcon icon={faChevronRight} />
        </button>
        <div className="games__dots" role="group" aria-label="Choisir un jeu">
          {games.map((g, i) => (
            <button
              key={g.rank}
              type="button"
              className={`games__dot${i === active ? ' is-active' : ''}`}
              onClick={() => goTo(i)}
              aria-label={`Numéro ${g.rank} : ${g.title}`}
              aria-current={i === active ? 'true' : undefined}
            />
          ))}
        </div>
      </div>

      <p className="games__credit">
        {IGDB_CREDIT} ·{' '}
        <a href="https://www.igdb.com" target="_blank" rel="noopener noreferrer">
          igdb.com
        </a>
      </p>

      <p className="visually-hidden" aria-live="polite">
        Numéro {current.rank} : {current.title}
      </p>
    </section>
    </ParallaxProvider>
  )
}

export default FavoriteGames
