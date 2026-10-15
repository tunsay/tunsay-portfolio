// La version « light » de lottie-web (rendu SVG, sans moteur d'expressions)
// n'a pas de types propres : elle expose le même lecteur que le paquet principal.
declare module 'lottie-web/build/player/lottie_light' {
  import lottie from 'lottie-web'
  export default lottie
}
