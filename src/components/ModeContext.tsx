import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/** « job » : la partie professionnelle (par défaut) · « hobby » : les loisirs */
export type Mode = 'job' | 'hobby'

interface ModeContextValue {
  /** Mode affiché : thème, textes, sections */
  mode: Mode
  /** Mode demandé par le visiteur. Le sélecteur le reflète tout de suite ;
   *  `mode` le rejoint une fois la page remontée en haut. */
  target: Mode
  setMode: (next: Mode) => void
}

const ModeContext = createContext<ModeContextValue | null>(null)

/** Couleur de la barre du navigateur sur mobile */
const THEME_COLOR: Record<Mode, string> = { job: '#000000', hobby: '#0a1730' }

/** Durée maximale d'attente de la remontée en haut de page (ms) */
const SCROLL_TOP_TIMEOUT = 1500

/**
 * WIP partie loisirs : le lien direct ?mode=hobby est désactivé, pour que la
 * page ne s'ouvre que par le geste secret (5 clics sur l'avatar, voir Home.tsx).
 * Pour le réactiver : passer à true et décommenter le script de public/index.html.
 */
const DEEP_LINK = false

/**
 * On arrive toujours côté job : le choix n'est volontairement pas mémorisé
 * d'une visite à l'autre (sauf lien direct ?mode=hobby, si DEEP_LINK est actif).
 */
function initialMode(): Mode {
  if (!DEEP_LINK) return 'job'
  return new URLSearchParams(window.location.search).get('mode') === 'hobby'
    ? 'hobby'
    : 'job'
}

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setApplied] = useState<Mode>(initialMode)
  const [target, setTarget] = useState<Mode>(mode)
  // Numéro de la dernière demande : une demande plus récente annule l'attente d'une plus ancienne
  const request = useRef(0)

  // Le thème (data-mode), la barre du navigateur et l'adresse suivent le mode affiché
  useLayoutEffect(() => {
    document.documentElement.dataset.mode = mode
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLOR[mode])

    if (!DEEP_LINK) return
    const url = new URL(window.location.href)
    if (mode === 'hobby') url.searchParams.set('mode', 'hobby')
    else url.searchParams.delete('mode')
    if (url.href !== window.location.href) {
      // history.state est conservé : React Router y range sa position
      window.history.replaceState(window.history.state, '', url)
    }
  }, [mode])

  useEffect(
    () => () => {
      request.current += 1
    },
    []
  )

  const setMode = useCallback((next: Mode) => {
    const id = ++request.current
    setTarget(next)
    const apply = () => {
      if (id === request.current) setApplied(next)
    }

    // Côté loisirs, il n'y a qu'un écran : on remonte avant de basculer, sinon
    // la page raccourcirait d'un coup sous les yeux du visiteur.
    if (next === 'hobby' && window.scrollY > 8) {
      // pas de behavior explicite : la CSS décide (fluide, ou instantané si mouvement réduit)
      window.scrollTo({ top: 0 })
      const start = performance.now()
      const wait = () => {
        if (id !== request.current) return
        if (window.scrollY <= 2 || performance.now() - start > SCROLL_TOP_TIMEOUT) {
          apply()
        } else {
          requestAnimationFrame(wait)
        }
      }
      requestAnimationFrame(wait)
    } else {
      apply()
    }
  }, [])

  const value = useMemo(
    () => ({ mode, target, setMode }),
    [mode, target, setMode]
  )

  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>
}

export function useMode(): ModeContextValue {
  const ctx = useContext(ModeContext)
  if (!ctx) throw new Error('useMode doit être utilisé dans <ModeProvider>')
  return ctx
}
