import { useEffect, useRef, useState } from 'react'
import type { AnimationItem } from 'lottie-web'

/**
 * Joue une animation Lottie (rendu SVG, lecteur « light » de lottie-web).
 *
 * - le lecteur et le JSON ne sont chargés que lorsque le bloc approche de l'écran ;
 * - l'animation se met en pause hors écran ;
 * - pour les visiteurs qui limitent les animations, elle reste figée sur le repère
 *   « poster » du JSON ;
 * - l'espace est réservé avant le chargement (width / height) : rien ne bouge à l'apparition.
 */

interface LottiePlayerProps {
  /** Import dynamique du JSON, par exemple () => import('../assets/lottie/sound.json') */
  load: () => Promise<{ default: object }>
  /** Dimensions de l'animation (voir src/assets/lottie/manifest.json) */
  width: number
  height: number
  /** Classe du conteneur ; « is-ready » y est ajoutée une fois l'animation affichée */
  className?: string
}

function LottiePlayer({ load, width, height, className = '' }: LottiePlayerProps) {
  const holderRef = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [ready, setReady] = useState(false)

  // Charger seulement quand le bloc approche de l'écran
  useEffect(() => {
    const el = holderRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true)
          io.disconnect()
        }
      },
      { rootMargin: '400px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let cancelled = false
    let anim: AnimationItem | undefined
    let visibility: IntersectionObserver | undefined

    ;(async () => {
      const [{ default: lottie }, { default: data }] = await Promise.all([
        import('lottie-web/build/player/lottie_light'),
        load(),
      ])
      const holder = holderRef.current
      if (cancelled || !holder) return

      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches

      anim = lottie.loadAnimation({
        container: holder,
        renderer: 'svg',
        loop: true,
        autoplay: false,
        // lottie-web modifie les données qu'on lui donne : on lui passe une copie
        animationData: JSON.parse(JSON.stringify(data)),
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
      })

      anim.addEventListener('DOMLoaded', () => {
        if (cancelled || !anim) return
        setReady(true)
        if (reduced) {
          anim.goToAndStop('poster')
          return
        }
        // joue seulement quand il est visible
        visibility = new IntersectionObserver(([entry]) => {
          if (entry.isIntersecting) anim?.play()
          else anim?.pause()
        })
        visibility.observe(holder)
      })
    })()

    return () => {
      cancelled = true
      visibility?.disconnect()
      anim?.destroy()
      setReady(false)
    }
  }, [near, load])

  return (
    <div
      ref={holderRef}
      className={`${className}${ready ? ' is-ready' : ''}`}
      style={{ aspectRatio: `${width} / ${height}` }}
      aria-hidden="true"
    />
  )
}

export default LottiePlayer
