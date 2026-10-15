import pose1 from '../assets/poses/pose-1.webp'
import pose1m from '../assets/poses/pose-1m.webp'
import pose2 from '../assets/poses/pose-2.webp'
import pose3 from '../assets/poses/pose-3.webp'
import pose3m from '../assets/poses/pose-3m.webp'
import pose4 from '../assets/poses/pose-4.webp'
import pose5 from '../assets/poses/pose-5.webp'
import pose6 from '../assets/poses/pose-6.webp'

/**
 * Le développeur de dos devant son PC : une image par pose ; la pose active
 * apparaît en fondu pendant que la précédente s'efface (voir .pose en SCSS).
 *
 * Les images viennent du sprite fourni (détourées, alignées sur la pose 2) ;
 * « 1m » et « 3m » sont les poses 1 et 3 inversées pour regarder à gauche.
 * Repère : celui des images (495 × 440) ; il sert aussi à accrocher les traits.
 */

export type PoseKey = '1' | '1m' | '2' | '3' | '3m' | '4' | '5' | '6'

/** Pose de repos : face à l'écran */
export const IDLE_POSE: PoseKey = '2'

const POSES: Record<PoseKey, string> = {
  '1': pose1,
  '1m': pose1m,
  '2': pose2,
  '3': pose3,
  '3m': pose3m,
  '4': pose4,
  '5': pose5,
  '6': pose6,
}

export const SCENE_VIEWBOX = { x: 0, y: 0, w: 495, h: 440 }

/** Centre de l'écran du laptop : point visé par le zoom */
export const SCREEN_CENTER: [number, number] = [241, 208]

/** Points du corps (fixes d'une pose à l'autre) où s'accrochent les six traits */
export const SCENE_TARGETS: Record<string, [number, number]> = {
  laptopTopLeft: [108, 176],
  shoulderLeft: [129, 276],
  lowerLeft: [119, 356],
  laptopTopRight: [387, 176],
  shoulderRight: [366, 276],
  lowerRight: [376, 356],
}

export default function TeaserScene({ pose }: { pose: PoseKey }) {
  const { w, h } = SCENE_VIEWBOX
  return (
    <div className="pose-stack" aria-hidden="true">
      {(Object.keys(POSES) as PoseKey[]).map((key) => (
        <img
          key={key}
          className={`pose${key === pose ? ' is-on' : ''}`}
          src={POSES[key]}
          alt=""
          width={w}
          height={h}
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ))}
    </div>
  )
}
