// Fichier GÉNÉRÉ par scripts/fetch-games.mjs (node scripts/fetch-games.mjs --write) : ne pas modifier à la main.
// Contient uniquement des informations publiques sur les jeux ; aucun identifiant IGDB.

import image1 from '../assets/games/metal-gear-solid-3-snake-eater-art.jpg'
import logo_konami from '../assets/games/logo-konami.png'
import image2 from '../assets/games/silent-hill-2-art.jpg'
import logo_team_silent from '../assets/games/logo-team-silent.png'
import image3 from '../assets/games/final-fantasy-ix-cover.jpg'
import logo_square from '../assets/games/logo-square.png'
import image4 from '../assets/games/the-legend-of-zelda-majora-s-mask-cover.jpg'
import logo_nintendo_ead from '../assets/games/logo-nintendo-ead.png'
import image5 from '../assets/games/resident-evil-4-art.jpg'
import logo_capcom from '../assets/games/logo-capcom.png'
import image6 from '../assets/games/castlevania-symphony-of-the-night-cover.jpg'
import image7 from '../assets/games/metroid-prime-art.jpg'
import logo_retro_studios from '../assets/games/logo-retro-studios.png'
import image8 from '../assets/games/the-witcher-3-wild-hunt-art.jpg'
import logo_cd_projekt_red from '../assets/games/logo-cd-projekt-red.png'
import image9 from '../assets/games/elden-ring-art.jpg'
import logo_fromsoftware from '../assets/games/logo-fromsoftware.png'
import image10 from '../assets/games/mass-effect-trilogy-cover.jpg'
import logo_bioware from '../assets/games/logo-bioware.png'

export interface GameImage {
  src: string
  width: number
  height: number
  /** Largeur du fichier d'origine chez IGDB (les petites images sont agrandies) */
  sourceWidth: number
  /** Illustration de moins de 1600 px de large à l'origine */
  lowRes?: boolean
}

export interface GameEntry {
  rank: number
  igdbId: number
  title: string
  platform: string
  year: number
  publisher: string
  developer: string
  /** dark : trop sombre pour le fond marine du site, à afficher en blanc */
  developerLogo: { src: string; width: number; height: number; dark: boolean } | null
  /** art : illustration paysage en plein écran · cover : jaquette entière en bandeau */
  background: 'art' | 'cover'
  image: GameImage
}

/** Du dernier (n° 10) au premier (n° 1) */
export const games: GameEntry[] = [
  {
    rank: 10,
    igdbId: 45181,
    title: "Mass Effect Trilogy",
    platform: "PC",
    year: 2012,
    publisher: "Electronic Arts",
    developer: "BioWare",
    developerLogo: { src: logo_bioware, width: 480, height: 86, dark: true },
    background: 'cover',
    image: { src: image10, width: 810, height: 1080, sourceWidth: 600 },
  },
  {
    rank: 9,
    igdbId: 119133,
    title: "Elden Ring",
    platform: "PC",
    year: 2022,
    publisher: "Bandai Namco Entertainment",
    developer: "FromSoftware",
    developerLogo: { src: logo_fromsoftware, width: 480, height: 42, dark: true },
    background: 'art',
    image: { src: image9, width: 1920, height: 1080, sourceWidth: 2560 },
  },
  {
    rank: 8,
    igdbId: 1942,
    title: "The Witcher 3: Wild Hunt",
    platform: "PC",
    year: 2015,
    publisher: "CD Projekt",
    developer: "CD Projekt RED",
    developerLogo: { src: logo_cd_projekt_red, width: 175, height: 120, dark: true },
    background: 'art',
    image: { src: image8, width: 1465, height: 1080, sourceWidth: 10681 },
  },
  {
    rank: 7,
    igdbId: 1105,
    title: "Metroid Prime",
    platform: "Nintendo GameCube",
    year: 2002,
    publisher: "Nintendo",
    developer: "Retro Studios",
    developerLogo: { src: logo_retro_studios, width: 480, height: 73, dark: true },
    background: 'art',
    image: { src: image7, width: 1920, height: 960, sourceWidth: 1600 },
  },
  {
    rank: 6,
    igdbId: 1128,
    title: "Castlevania: Symphony of the Night",
    platform: "PlayStation",
    year: 1997,
    publisher: "Konami",
    developer: "Konami",
    developerLogo: { src: logo_konami, width: 480, height: 81, dark: false },
    background: 'cover',
    image: { src: image6, width: 818, height: 1080, sourceWidth: 2184 },
  },
  {
    rank: 5,
    igdbId: 974,
    title: "Resident Evil 4",
    platform: "Nintendo GameCube",
    year: 2005,
    publisher: "Capcom",
    developer: "Capcom",
    developerLogo: { src: logo_capcom, width: 480, height: 86, dark: false },
    background: 'art',
    image: { src: image5, width: 1920, height: 1080, sourceWidth: 1920 },
  },
  {
    rank: 4,
    igdbId: 1030,
    title: "The Legend of Zelda: Majora's Mask",
    platform: "Nintendo 64",
    year: 2000,
    publisher: "Nintendo",
    developer: "Nintendo EAD",
    developerLogo: { src: logo_nintendo_ead, width: 480, height: 118, dark: false },
    background: 'cover',
    image: { src: image4, width: 810, height: 1080, sourceWidth: 1150 },
  },
  {
    rank: 3,
    igdbId: 421,
    title: "Final Fantasy IX",
    platform: "PlayStation",
    year: 2000,
    publisher: "Square",
    developer: "Square",
    developerLogo: { src: logo_square, width: 480, height: 47, dark: true },
    background: 'cover',
    image: { src: image3, width: 810, height: 1080, sourceWidth: 600 },
  },
  {
    rank: 2,
    igdbId: 481,
    title: "Silent Hill 2",
    platform: "PlayStation 2",
    year: 2001,
    publisher: "Konami",
    developer: "Team Silent",
    developerLogo: { src: logo_team_silent, width: 225, height: 85, dark: true },
    background: 'art',
    image: { src: image2, width: 1834, height: 1080, sourceWidth: 2048 },
  },
  {
    rank: 1,
    igdbId: 379,
    title: "Metal Gear Solid 3: Snake Eater",
    platform: "PlayStation 2",
    year: 2004,
    publisher: "Konami",
    developer: "Konami",
    developerLogo: { src: logo_konami, width: 480, height: 81, dark: false },
    background: 'art',
    image: { src: image1, width: 1920, height: 1080, sourceWidth: 1920 },
  },
]

export const IGDB_CREDIT = 'Données et images : IGDB'
