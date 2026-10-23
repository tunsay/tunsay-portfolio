import type { PieceData } from '../../components/piano/player'

/**
 * Les morceaux que je sais jouer, dans le bloc piano de la partie loisirs. Les notes
 * viennent de scripts/piano/build-pieces.mjs (fichiers MIDI de scripts/piano/sources/) et
 * ne se chargent qu'au moment où l'on lance le morceau. Sans `load`, le morceau est
 * annoncé mais pas encore jouable.
 */
export interface PianoPiece {
  id: string
  title: string
  composer: string
  /** jeu d'où vient le morceau */
  from?: string
  /** d'où vient la partition */
  credit: string
  creditUrl?: string
  load?: () => Promise<PieceData>
}

const json = (m: { default: unknown }) => m.default as PieceData

export const PIECES: PianoPiece[] = [
  {
    id: 'fallen-down',
    title: 'Fallen Down',
    composer: 'Toby Fox',
    from: 'Undertale',
    credit: 'Arrangement MIDI de Mrshadowcat (VGMusic)',
    creditUrl: 'https://www.vgmusic.com/music/computer/microsoft/windows/',
    load: () => import('./fallen-down.json').then(json),
  },
  {
    id: 'gymnopedie-1',
    title: 'Gymnopédie n° 1',
    composer: 'Erik Satie',
    credit: 'Partition du Mutopia Project, domaine public',
    creditUrl: 'https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=37',
    load: () => import('./gymnopedie-1.json').then(json),
  },
  {
    id: 'song-of-storms',
    title: 'Le Chant de la tempête',
    composer: 'Koji Kondo',
    from: 'Zelda : Ocarina of Time',
    credit: 'Arrangement MIDI de Chris Russo (Metal Master, VGMusic)',
    creditUrl: 'https://www.vgmusic.com/music/console/nintendo/n64/',
    load: () => import('./song-of-storms.json').then(json),
  },
  {
    id: 'lisa',
    title: 'Le thème de Lisa',
    composer: 'Akira Yamaoka',
    from: 'Silent Hill',
    credit: 'Arrangement MIDI de Nicholas Rees (VGMusic)',
    creditUrl: 'https://www.vgmusic.com/music/console/sony/ps1/',
    load: () => import('./lisa.json').then(json),
  },
]
