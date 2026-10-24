/**
 * L'énigme du loup et des moutons : les niveaux et les règles, sans 3D.
 *
 * On joue le loup. Il avance d'une case à la fois, sur l'herbe uniquement (les caisses
 * bloquent tout le monde). En avançant vers un mouton, il le pousse d'une case, si la case
 * derrière est de l'herbe libre. Un mouton poussé qui touche d'autres moutons (par les côtés)
 * éclate avec tout le groupe qu'il touche, de proche en proche. But : vider le plateau.
 *
 * Passage secret : une fois la bergerie vide, une combinaison (voir SheepBlock) ouvre la
 * barrière au-dessus de la 4e colonne ; le loup sort par là vers le niveau suivant.
 */

/** W : le loup, S : un mouton, # : une caisse, . : de l'herbe. Ligne 0 = le fond du plateau. */
export const LEVELS: string[][] = [
  ['WS....#', 'S####.S', '....#S#', '....#.#', '.S.S#.#', 'S...S.S', '..S.###'],
  [
    'S...S.#...',
    '..#...#.#S',
    '.S.#.#.S..',
    '#.S#S.S.##',
    '#S##.##..S',
    '..S#S...#.',
    '##..#S#S#S',
    'S.S.#.W.S.',
  ],
  [
    '..S.........W#',
    '....S.S.S.S...',
    '#.########.#..',
    '#.##.....#..S.',
    'S.##.....###..',
    '#.S##.##.###S.',
    'S.##..##.###..',
    '#.S#.........S',
    'S.##..#####...',
  ],
  // le niveau secret : on y est projeté par le gros mouton de la crypte (voir SLEEPERS)
  [
    'S..##S...S...S',
    '.#S#.#.#S#.##.',
    '....S....S....',
    '.##SWS##.#S#.#',
    '.##.S.#S...#.S',
    'S...#.S.#S.#.#',
    '#.S#S.#S..##..',
    '.S.S...#....S.',
    '...#S#S.S.#..#',
  ],
]

/** l'indice du niveau secret */
export const SECRET_LEVEL = 3

/**
 * Le passage vers le niveau secret, au niveau de nuit : cinq moutons y dorment, coincés contre
 * le bord ou les caisses (on ne peut que les cogner). Réveillés tous les cinq, dans n'importe
 * quel ordre, ils font sortir de la crypte un gros mouton furieux, qui envoie le loup valdinguer
 * jusqu'au niveau secret.
 */
export const SLEEPERS: Record<number, Cell[]> = {
  2: [
    { x: 0, y: 4 },
    { x: 2, y: 5 },
    { x: 0, y: 6 },
    { x: 2, y: 7 },
    { x: 0, y: 8 },
  ],
}

/** les numéros des moutons dormeurs d'un niveau (au départ du niveau) */
export function sleepersOf(level: number) {
  const cells = SLEEPERS[level] ?? []
  return initialState(level)
    .sheep.filter((s) => cells.some((c) => c.x === s.x && c.y === s.y))
    .map((s) => s.id)
}

/**
 * Le secret de chaque niveau pour passer au suivant :
 * - barn : la combinaison de la grange (3 lucarnes, 1 porte, la barrière), puis le chemin ;
 * - null : pas de secret (dernier niveau, niveau secret) : la bergerie vide, c'est la fin.
 * À tout moment (avant le niveau de l'OVNI), cinq tours sur soi-même dans le sens des aiguilles
 * d'une montre font venir un OVNI, qui emmène le loup au niveau UFO_LEVEL.
 */
export const SECRETS: ('barn' | 'ufo' | null)[] = ['barn', 'ufo', null, null]
export const UFO_LEVEL = 2

/** tours complets à faire pour appeler l'OVNI */
export const SPINS = 5

const CLOCKWISE: Record<Dir, Dir> = { right: 'down', down: 'left', left: 'up', up: 'right' }

/** les dernières directions jouées font-elles SPINS tours dans le sens des aiguilles d'une montre ? */
export function isSpin(dirs: Dir[]) {
  const n = SPINS * 4
  if (dirs.length < n) return false
  const last = dirs.slice(-n)
  return last.every((d, i) => i === 0 || CLOCKWISE[last[i - 1]] === d)
}

/** la colonne du passage secret (la 4e), en haut du plateau */
export const EXIT_X = 3

/**
 * Le chemin qui part de la barrière ouverte : des cases au-dessus du plateau (y négatif), clôturées
 * des deux côtés. Arrivé à la case y = -EXIT_AT, le loup passe à l'écran suivant.
 */
export const EXIT_AT = 3

export type Dir = 'up' | 'down' | 'left' | 'right'

export const STEP: Record<Dir, readonly [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
}

export interface Cell {
  x: number
  y: number
}

export interface Sheep extends Cell {
  id: number
}

export interface GameState {
  level: number
  wolf: Cell
  sheep: Sheep[]
  moves: number
  /** la barrière du passage secret est ouverte */
  exitOpen: boolean
}

export type Outcome =
  | { kind: 'move'; dir: Dir }
  /** `popped` : les moutons qui éclatent, vague par vague (le poussé, ses voisins, les voisins des voisins…) */
  | { kind: 'push'; dir: Dir; sheep: number; to: Cell; popped: number[][] }
  /** le loup bute : sur le bord, une caisse, ou un mouton qui ne peut pas avancer (`sheep`) */
  | { kind: 'blocked'; dir: Dir; by: 'edge' | 'wall' | 'sheep'; at: Cell; sheep?: number }
  /** le loup passe la barrière ouverte : niveau suivant */
  | { kind: 'exit'; dir: Dir }

export const levelSize = (level: number) => ({ width: LEVELS[level][0].length, height: LEVELS[level].length })
/** plus rien après ce niveau (pas de secret pour continuer) : le finir, c'est la fin */
export const isLastLevel = (level: number) => !SECRETS[level]

const WALLS = LEVELS.map((rows) => {
  const walls = new Set<string>()
  rows.forEach((row, y) =>
    row.split('').forEach((c, x) => {
      if (c === '#') walls.add(`${x},${y}`)
    })
  )
  return walls
})

export const isWall = (level: number, x: number, y: number) => WALLS[level].has(`${x},${y}`)

export function initialState(level = 0): GameState {
  let wolf: Cell = { x: 0, y: 0 }
  const sheep: Sheep[] = []
  LEVELS[level].forEach((row, y) =>
    row.split('').forEach((c, x) => {
      if (c === 'W') wolf = { x, y }
      if (c === 'S') sheep.push({ id: sheep.length, x, y })
    })
  )
  return { level, wolf, sheep, moves: 0, exitOpen: false }
}

/** le groupe de moutons collés au mouton `start`, par vagues de distance */
function popWaves(sheep: Sheep[], start: Sheep) {
  const at = new Map<string, Sheep>()
  sheep.forEach((s) => at.set(`${s.x},${s.y}`, s))
  const seen = new Set<number>([start.id])
  const waves: number[][] = [[start.id]]
  let front = [start]
  while (front.length) {
    const next: Sheep[] = []
    front.forEach((s) =>
      Object.values(STEP).forEach(([dx, dy]) => {
        const n = at.get(`${s.x + dx},${s.y + dy}`)
        if (n && !seen.has(n.id)) {
          seen.add(n.id)
          next.push(n)
        }
      })
    )
    if (next.length) waves.push(next.map((s) => s.id))
    front = next
  }
  return waves
}

/** un coup du loup : le nouvel état (inchangé s'il bute) et ce qui s'est passé, pour l'animer */
export function step(state: GameState, dir: Dir): { state: GameState; outcome: Outcome } {
  const { width, height } = levelSize(state.level)
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height
  const free = (x: number, y: number) => inside(x, y) && !isWall(state.level, x, y)
  const [dx, dy] = STEP[dir]
  const x = state.wolf.x + dx
  const y = state.wolf.y + dy

  // le chemin du passage secret, une fois la barrière ouverte : on y monte, on en redescend,
  // mais ses clôtures empêchent d'en sortir par les côtés
  if (state.exitOpen && x === EXIT_X && y < 0) {
    const moved = { ...state, wolf: { x, y }, moves: state.moves + 1 }
    return { state: moved, outcome: y <= -EXIT_AT ? { kind: 'exit', dir } : { kind: 'move', dir } }
  }
  if (!inside(x, y)) return { state, outcome: { kind: 'blocked', dir, by: 'edge', at: { x, y } } }
  if (isWall(state.level, x, y)) return { state, outcome: { kind: 'blocked', dir, by: 'wall', at: { x, y } } }

  const target = state.sheep.find((s) => s.x === x && s.y === y)
  if (!target) {
    return { state: { ...state, wolf: { x, y }, moves: state.moves + 1 }, outcome: { kind: 'move', dir } }
  }

  const to = { x: x + dx, y: y + dy }
  if (!free(to.x, to.y) || state.sheep.some((s) => s.x === to.x && s.y === to.y)) {
    return { state, outcome: { kind: 'blocked', dir, by: 'sheep', at: { x, y }, sheep: target.id } }
  }

  const pushed = { ...target, ...to }
  let sheep = state.sheep.map((s) => (s.id === target.id ? pushed : s))
  const waves = popWaves(sheep, pushed)
  const popped = waves.length > 1 ? waves : []
  if (popped.length) {
    const gone = new Set(popped.flat())
    sheep = sheep.filter((s) => !gone.has(s.id))
  }
  return {
    state: { ...state, wolf: { x, y }, sheep, moves: state.moves + 1 },
    outcome: { kind: 'push', dir, sheep: target.id, to, popped },
  }
}
