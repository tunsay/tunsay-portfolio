/** Le piano 3D a ses 88 touches : du la 0 (note MIDI 21) au do 8 (108). */
export const FIRST_KEY = 21
export const LAST_KEY = 108

const BLACK = new Set([1, 3, 6, 8, 10])

export const isBlack = (midi: number) => BLACK.has(midi % 12)

/**
 * Notes qui tombent sur le clavier pendant la lecture : temps (s) qu'une note met à descendre
 * du haut de sa piste jusqu'à sa touche. Le morceau démarre avec ce délai, pour que les
 * premières notes arrivent d'en haut.
 */
export const FALL_LOOKAHEAD = 1.8

/** une note qui tombe : [secondes avant d'atteindre la touche (négatif : elle joue), durée, note MIDI] */
export type FallingNote = [number, number, number]

/**
 * Jouer avec le clavier de l'ordinateur : on lit la touche physique (event.code), pas la
 * lettre, donc la disposition AZERTY marche aussi. Rangée du milieu = touches blanches à
 * partir du do 4 (Q S D F G H J K L M sur AZERTY), rangée du dessus = touches noires.
 */
export const KEYBOARD_NOTES: Record<string, number> = {
  KeyA: 60,
  KeyW: 61,
  KeyS: 62,
  KeyE: 63,
  KeyD: 64,
  KeyF: 65,
  KeyT: 66,
  KeyG: 67,
  KeyY: 68,
  KeyH: 69,
  KeyU: 70,
  KeyJ: 71,
  KeyK: 72,
  KeyO: 73,
  KeyL: 74,
  KeyP: 75,
  Semicolon: 76,
  Quote: 77,
}
