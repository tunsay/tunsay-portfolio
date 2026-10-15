import type { Mode } from './ModeContext'

/**
 * Contenu de l'écran d'accueil selon le mode. La mise en page (Home.tsx) est
 * la même : seuls ces textes changent.
 */
export interface HeroContent {
  /** Grand mot en filigrane derrière le texte */
  watermark: string
  name: string
  role: string
  pitch: string
  /** Suite de mots qui défile en haut de l'écran (répétée MARQUEE_REPEAT fois) */
  marquee: string
}

export const MODES: Mode[] = ['job', 'hobby']

export const MARQUEE_REPEAT = 30

export const HERO: Record<Mode, HeroContent> = {
  job: {
    watermark: 'about',
    name: 'Tuna Saygili',
    role: 'Développeur full stack & expert en sécurité applicative',
    pitch:
      'Je conçois des applications de A à Z et j’en assure la protection, du premier commit à la production. Habitué à intervenir là où la sécurité n’existe pas encore.',
    marquee:
      'Dynamique - Motivé - Curieux - Passioné - Investi - Perfectioniste - Javascript - React - Redux - Metal Gear Solid - Zelda - Test -',
  },
  // Textes provisoires : à réécrire quand le contenu de la partie loisirs sera arrêté
  hobby: {
    watermark: 'hobby',
    name: 'Tuna Saygili',
    role: 'Quand je ne code pas',
    pitch:
      'En dehors du travail, j’aime les jeux vidéo : Les jeux-vidéos font partie de mes hobby préférés. Cette page raconte un peu plus ce que j’aime dans la vie de tous les jours.',
    marquee:
      'Passionné - Curieux - Jeux vidéo - Metal Gear Solid - Zelda -',
  },
}
