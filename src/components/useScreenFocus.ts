import { RefObject, useEffect, useRef } from 'react'

/** au-delà de cette part visible, le bloc prend la main ; en deçà de LEAVE, il la rend */
const ENTER = 0.6
const LEAVE = 0.25

/** le visiteur est en train d'écrire, ou dans une fenêtre par-dessus la page : on ne lui prend pas le focus */
export function busyElsewhere(el: Element | null) {
  if (!(el instanceof HTMLElement) || el === document.body) return false
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('[role="dialog"], [aria-modal="true"]')
}

/** donne le focus au bloc qui arrive, sans défiler ; pris en défilant (pas à la touche Tab) : pas de cadre (voir index.css) */
export function takeFocus(el: HTMLElement) {
  if (el.contains(document.activeElement) || busyElsewhere(document.activeElement)) return
  el.dataset.screenFocus = ''
  el.focus({ preventScroll: true })
}

/** le bloc qu'on quitte rend le focus */
export function dropFocus(el: HTMLElement) {
  const focused = document.activeElement
  if (focused instanceof HTMLElement && el.contains(focused)) focused.blur()
}

/**
 * Bloc interactif au clavier (piano, carrousel…) : il a l'attention du clavier tant qu'il
 * est à l'écran, sans qu'il faille cliquer dessus. Le focus va au bloc qui arrive à l'écran ;
 * celui qu'on quitte le perd, comme s'il n'existait plus, et `onLeave` coupe ce qu'il faisait
 * (un morceau en cours…). Un seul bloc a donc la main à la fois.
 */
export function useScreenFocus(ref: RefObject<HTMLElement>, onLeave?: () => void) {
  const leave = useRef(onLeave)
  useEffect(() => {
    leave.current = onLeave
  })

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    let onScreen = false
    const observer = new IntersectionObserver(
      (entries) => {
        const ratio = entries[entries.length - 1].intersectionRatio
        if (!onScreen && ratio >= ENTER) {
          onScreen = true
          takeFocus(el)
        } else if (onScreen && ratio < LEAVE) {
          onScreen = false
          dropFocus(el)
          leave.current?.()
        }
      },
      { threshold: [LEAVE, ENTER] }
    )
    const forget = () => delete el.dataset.screenFocus
    el.addEventListener('blur', forget)
    observer.observe(el)
    return () => {
      observer.disconnect()
      el.removeEventListener('blur', forget)
    }
  }, [ref])
}
