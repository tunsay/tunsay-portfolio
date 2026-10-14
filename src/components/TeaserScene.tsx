/**
 * Illustration du teaser Sinéliance : un dev de dos, bien en face de son écran.
 * Dégradés doux, sans contours. Repère : 600 × 500 ; ces coordonnées servent
 * aussi à accrocher les traits des phrases (voir SCENE_TARGETS).
 */

export const SCENE_VIEWBOX = { x: 0, y: 0, w: 600, h: 500 }

/** Centre de l'écran : point visé par le zoom */
export const SCREEN_CENTER: [number, number] = [300, 163]

/** Points du dessin où s'accrochent les six traits */
export const SCENE_TARGETS: Record<string, [number, number]> = {
  monitorTopLeft: [134, 96],
  monitorMidLeft: [134, 200],
  shoulderLeft: [166, 356],
  monitorTopRight: [466, 96],
  monitorMidRight: [466, 200],
  shoulderRight: [434, 356],
}

/** De combien le personnage est remonté devant l'écran */
const LIFT = 64

/* ── Cheveux : forme, mèches regroupées autour d'un épi ── */

const HEAD =
  'M252 292 C243 256 249 222 276 211 C284 207 292 208 298 205 C304 203 312 206 320 209 C346 218 357 254 348 292 C347 312 340 326 326 331 C314 335 286 335 274 331 C260 326 253 312 252 292 Z'

const WHORL = { x: 306, y: 234 }
const SKULL = { cx: 300, cy: 272, rx: 49, ry: 66 }

function rng(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Distance entre l'épi et le bord du crâne dans une direction donnée */
function reach(angle: number) {
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const ox = WHORL.x - SKULL.cx
  const oy = WHORL.y - SKULL.cy
  const a = (dx / SKULL.rx) ** 2 + (dy / SKULL.ry) ** 2
  const b = (ox * dx) / SKULL.rx ** 2 + (oy * dy) / SKULL.ry ** 2
  const c = (ox / SKULL.rx) ** 2 + (oy / SKULL.ry) ** 2 - 1
  return (-b + Math.sqrt(b * b - a * c)) / a
}

const f = (n: number) => n.toFixed(1)

function buildHair() {
  const rand = rng(7)
  const clumps: { d: string; fill: string }[] = []
  const locks: { d: string; stroke: string; w: number }[] = []

  // Grosses mèches : alternance claire / sombre = le volume se lit de loin
  const N = 12
  for (let i = 0; i < N; i++) {
    const angle = (i / N) * Math.PI * 2 + (rand() - 0.5) * 0.3
    const len = reach(angle)
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    const nx = -dy
    const ny = dx
    const px = WHORL.x + dx * len * 1.02
    const py = WHORL.y + dy * len * 1.02
    const swirl = 7 + rand() * 6
    const mx = WHORL.x + dx * len * 0.5 + nx * swirl
    const my = WHORL.y + dy * len * 0.5 + ny * swirl
    const w = 14 + rand() * 10
    clumps.push({
      d: `M${f(WHORL.x)} ${f(WHORL.y)} Q${f(mx + nx * w)} ${f(my + ny * w)} ${f(px)} ${f(py)} Q${f(mx - nx * w)} ${f(my - ny * w)} ${f(WHORL.x)} ${f(WHORL.y)} Z`,
      fill:
        i % 2 === 0
          ? `rgba(255,190,140,${(0.16 + rand() * 0.08).toFixed(2)})`
          : `rgba(8,4,2,${(0.28 + rand() * 0.12).toFixed(2)})`,
    })
  }

  // Quelques mèches fines qui suivent le même mouvement
  for (let i = 0; i < 26; i++) {
    const angle = rand() * Math.PI * 2
    const len = reach(angle)
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    const nx = -dy
    const ny = dx
    const start = len * (0.3 + rand() * 0.35)
    const x0 = WHORL.x + dx * start
    const y0 = WHORL.y + dy * start
    const x1 = WHORL.x + dx * len * (0.9 + rand() * 0.1)
    const y1 = WHORL.y + dy * len * (0.9 + rand() * 0.1)
    const sw = 5 + rand() * 5
    locks.push({
      d: `M${f(x0)} ${f(y0)} Q${f((x0 + x1) / 2 + nx * sw)} ${f((y0 + y1) / 2 + ny * sw)} ${f(x1)} ${f(y1)}`,
      stroke:
        rand() > 0.3
          ? `rgba(255,170,110,${(0.22 + rand() * 0.14).toFixed(2)})`
          : `rgba(6,3,2,${(0.3 + rand() * 0.15).toFixed(2)})`,
      w: 1 + rand() * 0.8,
    })
  }
  return { clumps, locks }
}

const HAIR = buildHair()

/* ── Dessin ── */

export default function TeaserScene() {
  const { x, y, w, h } = SCENE_VIEWBOX
  return (
    <svg className="scene" viewBox={`${x} ${y} ${w} ${h}`} aria-hidden="true">
      <defs>
        <linearGradient id="g-frame" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#434958" />
          <stop offset="1" stopColor="#1b1e28" />
        </linearGradient>
        <radialGradient id="g-screen" cx="0.5" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#22315f" />
          <stop offset="1" stopColor="#0a0d1b" />
        </radialGradient>
        <linearGradient id="g-glare" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="0.55" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="g-stand" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2a2e3a" />
          <stop offset="0.5" stopColor="#4b5162" />
          <stop offset="1" stopColor="#2a2e3a" />
        </linearGradient>
        <linearGradient id="g-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c08955" />
          <stop offset="1" stopColor="#8a5a34" />
        </linearGradient>
        <linearGradient id="g-wood-edge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6e4527" />
          <stop offset="1" stopColor="#3f2614" />
        </linearGradient>
        <linearGradient id="g-leg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a3a22" />
          <stop offset="1" stopColor="#5a3a22" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="g-chair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2e42" />
          <stop offset="1" stopColor="#10121c" />
        </linearGradient>
        <linearGradient id="g-hoodie" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7099ff" />
          <stop offset="0.55" stopColor="#3d5fe0" />
          <stop offset="1" stopColor="#2441b8" />
        </linearGradient>
        <linearGradient id="g-hoodie-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#0a1030" stopOpacity="0.55" />
          <stop offset="0.3" stopColor="#0a1030" stopOpacity="0" />
          <stop offset="0.7" stopColor="#0a1030" stopOpacity="0" />
          <stop offset="1" stopColor="#0a1030" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id="g-hoodie-light" cx="0.5" cy="0" r="0.7">
          <stop offset="0" stopColor="#bcd0ff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#bcd0ff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="g-hood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c46b8" />
          <stop offset="1" stopColor="#4a6fe8" />
        </linearGradient>
        <radialGradient id="g-skin" cx="0.5" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#f6cfa9" />
          <stop offset="1" stopColor="#cf9468" />
        </radialGradient>
        {/* Cheveux : racines sombres → pointes cuivrées */}
        <linearGradient
          id="g-hair"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="205"
          x2="0"
          y2="334"
        >
          <stop offset="0" stopColor="#1a110c" />
          <stop offset="0.3" stopColor="#2f1b10" />
          <stop offset="0.55" stopColor="#5e2c14" />
          <stop offset="0.8" stopColor="#a94a1c" />
          <stop offset="1" stopColor="#dc6a2a" />
        </linearGradient>
        <linearGradient
          id="g-hair-shadow"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="290"
          x2="0"
          y2="334"
        >
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#1a0c06" stopOpacity="0.45" />
        </linearGradient>
        <linearGradient
          id="g-neck-shade"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="318"
          x2="0"
          y2="350"
        >
          <stop offset="0" stopColor="#23120a" stopOpacity="0.7" />
          <stop offset="1" stopColor="#23120a" stopOpacity="0" />
        </linearGradient>
        <clipPath id="c-head">
          <path d={HEAD} />
        </clipPath>
        <linearGradient id="g-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.82" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask
          id="m-fade"
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="600"
          height="500"
        >
          <rect width="600" height="500" fill="url(#g-fade)" />
        </mask>
        <linearGradient id="g-mug" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c5cad6" />
        </linearGradient>
        <filter id="f-soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
        <filter id="f-blur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
        <clipPath id="c-screen">
          <rect x="146" y="56" width="308" height="214" rx="6" />
        </clipPath>
      </defs>

      <g className="scene-body" mask="url(#m-fade)">
        {/* Pieds du bureau */}
        <rect x="70" y="368" width="16" height="140" fill="url(#g-leg)" />
        <rect x="514" y="368" width="16" height="140" fill="url(#g-leg)" />

        {/* Écran */}
        <rect x="285" y="288" width="30" height="40" fill="url(#g-stand)" />
        <rect x="236" y="324" width="128" height="10" rx="5" fill="url(#g-stand)" />
        <rect x="132" y="42" width="336" height="246" rx="14" fill="url(#g-frame)" />
        <rect x="146" y="56" width="308" height="214" rx="6" fill="url(#g-screen)" />

        <g clipPath="url(#c-screen)">
          <g className="code">
            <rect className="code-line l1" x="170" y="80" width="96" height="9" rx="4.5" fill="#7aa2ff" />
            <rect className="code-line l2" x="190" y="100" width="150" height="9" rx="4.5" fill="#7ee0a1" />
            <rect className="code-line l3" x="190" y="120" width="104" height="9" rx="4.5" fill="#ffcf6b" />
            <rect className="code-line l4" x="170" y="140" width="176" height="9" rx="4.5" fill="#c79bff" />
            <rect className="code-line l5" x="190" y="160" width="122" height="9" rx="4.5" fill="#7aa2ff" />
            <rect className="code-line l6" x="190" y="180" width="164" height="9" rx="4.5" fill="#7ee0a1" />
            <rect className="code-line l7" x="170" y="200" width="70" height="9" rx="4.5" fill="#ff9f6b" />
            <rect className="code-line l8" x="190" y="220" width="130" height="9" rx="4.5" fill="#7aa2ff" />
          </g>
          <g className="bug">
            <g stroke="#ff6b6b" strokeWidth="2.4" strokeLinecap="round">
              <path d="M-10 -4 L-17 -10 M-10 2 L-18 2 M-10 8 L-17 14 M10 -4 L17 -10 M10 2 L18 2 M10 8 L17 14 M-4 -11 L-8 -18 M4 -11 L8 -18" />
            </g>
            <ellipse cx="0" cy="2" rx="11" ry="13" fill="#ff5a5f" />
            <ellipse cx="0" cy="-12" rx="6" ry="6" fill="#ff5a5f" />
            <ellipse cx="-2.4" cy="-13" rx="1.5" ry="1.5" fill="#0a0d1b" />
            <ellipse cx="2.4" cy="-13" rx="1.5" ry="1.5" fill="#0a0d1b" />
          </g>
        </g>
        <path d="M146 56 H330 L146 210 Z" fill="url(#g-glare)" />

        {/* Bureau */}
        <rect x="40" y="332" width="520" height="24" rx="10" fill="url(#g-wood)" />
        <rect x="40" y="350" width="520" height="14" rx="6" fill="url(#g-wood-edge)" />

        {/* Tasse + vapeur */}
        <rect x="486" y="300" width="30" height="36" rx="6" fill="url(#g-mug)" />
        <path d="M516 308 Q532 308 532 320 Q532 330 516 328" fill="none" stroke="#d9dde7" strokeWidth="5" strokeLinecap="round" />
        <path className="steam s1" d="M494 292 Q488 280 496 270 Q502 260 496 250" />
        <path className="steam s2" d="M506 292 Q500 280 508 270 Q514 260 508 250" />

        {/* Chaise, montée avec lui */}
        <g transform={`translate(0 ${-LIFT})`}>
          <rect x="186" y="336" width="228" height={170 + LIFT} rx="40" fill="url(#g-chair)" />
        </g>

        {/* Personnage : disparaît au clic, devient transparent au survol */}
        <g className="character" transform={`translate(0 ${-LIFT})`}>
          {/* Épaules et bras larges, bras qui tapent légèrement */}
          <g transform="translate(300 0) scale(1.14 1) translate(-300 0)">
            <g className="hand hand-l">
              <path d="M200 392 Q165 410 160 462 Q160 480 184 478 Q204 440 232 420 Z" fill="url(#g-hoodie)" />
              <path d="M200 392 Q165 410 160 462 Q160 480 184 478 Q204 440 232 420 Z" fill="url(#g-hoodie-side)" />
            </g>
            <g className="hand hand-r">
              <path d="M400 392 Q435 410 440 462 Q440 480 416 478 Q396 440 368 420 Z" fill="url(#g-hoodie)" />
              <path d="M400 392 Q435 410 440 462 Q440 480 416 478 Q396 440 368 420 Z" fill="url(#g-hoodie-side)" />
            </g>

            {/* Torse (prolongé vers le bas : il est remonté) */}
            <path d={`M178 420 Q172 384 216 372 Q262 362 300 362 Q338 362 384 372 Q428 384 422 420 L438 ${506 + LIFT + 10} L162 ${506 + LIFT + 10} Z`} fill="url(#g-hoodie)" />
            <path d={`M178 420 Q172 384 216 372 Q262 362 300 362 Q338 362 384 372 Q428 384 422 420 L438 ${506 + LIFT + 10} L162 ${506 + LIFT + 10} Z`} fill="url(#g-hoodie-side)" />
            <ellipse cx="300" cy="392" rx="120" ry="40" fill="url(#g-hoodie-light)" />

            {/* Capuche */}
            <ellipse cx="300" cy="376" rx="70" ry="22" fill="url(#g-hood)" />
          </g>

          {/* Cou + oreilles */}
          <rect x="268" y="314" width="64" height="62" rx="20" fill="url(#g-skin)" />
          <rect x="268" y="318" width="64" height="32" fill="url(#g-neck-shade)" />
          <ellipse cx="254" cy="296" rx="9" ry="15" fill="url(#g-skin)" />
          <ellipse cx="346" cy="296" rx="9" ry="15" fill="url(#g-skin)" />

          {/* Barbe qui dépasse sous les oreilles */}
          <g filter="url(#f-soft)">
            <path d="M252 306 Q246 330 262 340 Q272 324 268 306 Z" fill="#2a1a11" />
            <path d="M348 306 Q354 330 338 340 Q328 324 332 306 Z" fill="#2a1a11" />
          </g>

          {/* Cheveux : dégradé, grosses mèches autour d'un épi, reflets */}
          <path d={HEAD} fill="url(#g-hair)" />
          <g clipPath="url(#c-head)">
            <g filter="url(#f-soft)">
              {HAIR.clumps.map((c, i) => (
                <path key={i} d={c.d} fill={c.fill} />
              ))}
            </g>
            <g fill="none" strokeLinecap="round">
              {HAIR.locks.map((l, i) => (
                <path key={i} d={l.d} stroke={l.stroke} strokeWidth={l.w} />
              ))}
            </g>
            {/* Ombre près de la nuque et des oreilles */}
            <rect x="240" y="290" width="120" height="50" fill="url(#g-hair-shadow)" />
            <ellipse cx="266" cy="298" rx="10" ry="20" fill="#050302" opacity="0.4" filter="url(#f-blur)" />
            <ellipse cx="334" cy="298" rx="10" ry="20" fill="#050302" opacity="0.4" filter="url(#f-blur)" />
            {/* Reflets : lumière de l'écran sur le dessus, lueur chaude sur le côté */}
            <path d="M262 250 Q300 220 342 250 Q300 236 262 250 Z" fill="#bcd3ff" opacity="0.24" filter="url(#f-soft)" />
            <ellipse cx="282" cy="240" rx="22" ry="9" transform="rotate(-18 282 240)" fill="#ffb98a" opacity="0.22" filter="url(#f-blur)" />
          </g>

          {/* Lunettes : branches au-dessus des oreilles */}
          <g fill="none" stroke="#15151c" strokeWidth="2.2" strokeLinecap="round">
            <path d="M253 281 Q245 283 243 292" />
            <path d="M347 281 Q355 283 357 292" />
          </g>
        </g>
      </g>
    </svg>
  )
}
