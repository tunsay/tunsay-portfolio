import manifest from '../assets/lottie/manifest.json'
import LottiePlayer from './LottiePlayer'
import './SoundRandomizerLottie.scss'

/**
 * Illustration animée du Sound Randomizer (scripts/build-sound-lottie.mjs) :
 * réglage de l'intervalle, choix d'un dossier, liste de pistes, compte à
 * rebours avec avertissement, tirage au sort puis lecture d'une piste. Sans
 * rien toucher, un second compte à rebours aléatoire enchaîne ensuite une
 * autre piste, automatiquement. Tout est visuel : aucun son n'est joué.
 */

const load = () => import('../assets/lottie/sound.json')

function SoundRandomizerLottie() {
  return (
    <div
      className="sr-lottie"
      role="img"
      aria-label="Illustration animée du Sound Randomizer : on règle l'intervalle, on choisit un dossier de pistes MP3, un compte à rebours prévient qu'un son va se lancer, puis une piste est tirée au sort et jouée. Ensuite, sans rien toucher, un nouveau compte à rebours aléatoire relance automatiquement une autre piste."
    >
      <LottiePlayer
        className="sr-lottie__anim"
        load={load}
        width={manifest.sound.w}
        height={manifest.sound.h}
      />
    </div>
  )
}

export default SoundRandomizerLottie
