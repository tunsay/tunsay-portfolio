import { RefObject, useEffect, useRef } from 'react'

/**
 * Geste secret : `count` clics rapprochés (moins de `gap` ms entre deux) sur
 * l'élément déclenchent `onTrigger`.
 *
 * Rien ne doit trahir que l'élément est cliquable : pas de curseur pointeur,
 * pas de rôle ni de focus clavier. Le listener est donc posé à la main plutôt
 * qu'en JSX, pour ne rien ajouter à l'élément côté accessibilité.
 */
export function useSecretClicks(
  ref: RefObject<HTMLElement>,
  onTrigger: () => void,
  count = 5,
  gap = 1500
) {
  const trigger = useRef(onTrigger)
  useEffect(() => {
    trigger.current = onTrigger
  })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let clicks = 0
    let last = 0
    const onClick = () => {
      const now = performance.now()
      // un clic trop tardif repart de zéro
      clicks = now - last > gap ? 1 : clicks + 1
      last = now
      if (clicks >= count) {
        clicks = 0
        trigger.current()
      }
    }
    el.addEventListener('click', onClick)
    return () => el.removeEventListener('click', onClick)
  }, [ref, count, gap])
}
