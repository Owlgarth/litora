// What the pictures on the progress cards are made of. Each sign means the same on all of them:
//   a light piece or pennant is mine, a dark one belongs to somebody else
//   a golden edge: this is new, chosen or better now. A red cross: this goes away. A tag with 0: it costs nothing
//   an eye: look at this. A shape of dashes: here something stood
//   a pennant is a player, as next to the names in the game. A number on it: how many points this player has
// A picture is 100 x 100. Its field goes on around it, so it fits into boxes of other proportions too.
import { useId, type ReactNode } from 'react'
import { type GlyphName } from './glyphs'
import { CARD_COLOR, GlyphAt, type Card } from './icons'

type Point = [x: number, y: number]
type Whose = 'mine' | 'other'
type At = { x: number; y: number }

const INK = '#1d1610'
const IVORY = '#f6ebd0'
const GOLD = '#f2c14e'
const RED = '#c5301f'
const PAINT = {
  mine: { fill: IVORY, shade: '#bfa673', edge: INK },
  other: { fill: '#3a3743', shade: '#201e27', edge: '#efe2c3' },
}
/** The same line around everything, however large it is drawn. */
const LINE = 1.5
const round = (n: number) => Math.round(n * 100) / 100
const round3 = (n: number) => Math.round(n * 1000) / 1000
const place = ({ x, y }: At, scale = 1, turn = 0) =>
  `translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}${scale === 1 ? '' : ` scale(${scale})`}`

/** Draws a shape a second time below itself, with a wide golden edge. */
const Fresh = ({ d, size }: { d: string; size: number }) => (
  <g strokeLinejoin="round">
    <path d={d} stroke={INK} strokeWidth={round3((LINE + 6.4) / size)} />
    <path d={d} stroke={GOLD} strokeWidth={round3((LINE + 4.4) / size)} />
  </g>
)

// ---- The map ----
const hexagon = (r: number) =>
  `M${[30, 90, 150, 210, 270, 330]
    .map((a) => (a * Math.PI) / 180)
    .map((a) => `${round(Math.cos(a) * r)} ${round(Math.sin(a) * r)}`)
    .join('L')}Z`

type Land = 'fields' | 'mountains' | 'forest' | 'pasture' | 'hills'
type Spot = [x: number, y: number, size: number]
// The colours and symbols of the map.
const LAND: Record<Land, { light: string; dark: string; ink: string; symbol?: GlyphName; spots?: Spot[] }> = {
  fields: {
    ...{ light: '#e6c06a', dark: '#a87a2a', ink: '#5d3c0c', symbol: 'grain' },
    spots: [
      [-0.4, -0.2, 0.42],
      [0, -0.38, 0.5],
      [0.4, -0.2, 0.42],
      [-0.4, 0.26, 0.42],
      [0, 0.18, 0.5],
      [0.4, 0.26, 0.42],
    ],
  },
  mountains: {
    ...{ light: '#b3b6bc', dark: '#5f646e', ink: '#262a33', symbol: 'peak' },
    spots: [
      [0, -0.2, 0.86],
      [-0.36, 0.3, 0.44],
      [0.36, 0.3, 0.44],
    ],
  },
  forest: {
    ...{ light: '#6f9159', dark: '#33502f', ink: '#162c1b', symbol: 'tree' },
    spots: [
      [-0.38, -0.24, 0.42],
      [0, -0.44, 0.44],
      [0.38, -0.24, 0.42],
      [-0.42, 0.24, 0.4],
      [0.42, 0.24, 0.4],
    ],
  },
  pasture: {
    ...{ light: '#b6c478', dark: '#748749', ink: '#f8f3e3', symbol: 'wool' },
    spots: [
      [-0.32, -0.32, 0.4],
      [0.32, -0.32, 0.38],
      [-0.42, 0.24, 0.34],
      [0.43, 0.24, 0.36],
    ],
  },
  hills: { light: '#c97a57', dark: '#813f29', ink: '#4f1f10' },
}
export function Tile({ x, y, r, land, plain }: At & { r: number; land: Land; plain?: boolean }) {
  const id = useId()
  const { light, dark, ink, symbol, spots = [] } = LAND[land]
  return (
    <g transform={place({ x, y })}>
      <linearGradient id={id} x1=".2" y1="0" x2=".8" y2="1">
        <stop stopColor={light} />
        <stop offset="1" stopColor={dark} />
      </linearGradient>
      <path d={hexagon(r)} fill="#dcc99c" stroke={INK} strokeWidth="1" />
      <path d={hexagon(r * 0.82)} fill={`url(#${id})`} stroke={INK} strokeWidth={r * 0.045} />
      {symbol && !plain && (
        <g fill={ink}>
          {spots.map(([sx, sy, size]) => (
            <GlyphAt key={`${sx} ${sy}`} name={symbol} x={sx * r} y={sy * r} size={size * r} />
          ))}
        </g>
      )}
    </g>
  )
}

/** A Number marker, with its dots. */
export const Marker = ({ x, y, r, n }: At & { r: number; n: number }) => {
  const dots = 6 - Math.abs(7 - n)
  return (
    <g transform={place({ x, y }, r)}>
      <circle cy=".09" r="1.04" fill="#0007" />
      <circle r="1" fill="#f8f0dc" stroke={INK} strokeWidth=".1" />
      <Digits n={n} y={0.28} size={1.12} />
      {Array.from({ length: dots }, (_, i) => (
        <circle key={i} cx={(i - (dots - 1) / 2) * 0.24} cy=".6" r=".09" fill={INK} />
      ))}
    </g>
  )
}
const Digits = ({
  n,
  x = 0,
  y,
  size,
  fill = INK,
}: {
  n: string | number
  x?: number
  y: number
  size: number
  fill?: string
}) => (
  <text x={x} y={y} fontSize={size} fontWeight="800" textAnchor="middle" fill={fill} stroke="none">
    {n}
  </text>
)

// ---- Pieces, in the shapes of the map, with more detail. `size` is the side of a Tile. ----
type PieceProps = At & { size: number; whose?: Whose; fresh?: boolean; turn?: number }
const Solid = ({
  whose = 'mine',
  fresh,
  d,
  shade,
  light,
  ...at
}: PieceProps & { d: string; shade?: string; light?: string }) => {
  const { fill, shade: dark, edge } = PAINT[whose]
  return (
    <g transform={place(at, at.size, at.turn)}>
      {fresh && <Fresh d={d} size={at.size} />}
      <path d={d} fill={fill} stroke={edge} strokeWidth={round3(LINE / at.size)} strokeLinejoin="round" />
      {shade && <path d={shade} fill={dark} />}
      {light && <path d={light} fill="none" stroke={whose === 'mine' ? '#8d774c' : '#8f8878'} strokeWidth=".016" />}
    </g>
  )
}
export const Village = (props: PieceProps) => (
  <Solid
    {...props}
    d="M-.17.2V-.02H-.25L0-.26.25-.02H.17V.2Z"
    shade="M-.17-.02H.17V.03H-.17ZM-.045.2V.08H.045V.2Z"
    light="M-.19-.06 0-.23.19-.06M.09.07H.155M.09.105H.155M.09.14H.155M.09.175H.155M-.155.07H-.09M-.155.105H-.09"
  />
)
export const City = (props: PieceProps) => (
  <Solid
    {...props}
    d="M-.32.23V-.29h.07v.06h.05v-.06h.06v.06h.05v-.06H-.01V-.08L.14-.22.33-.03H.29V.23Z"
    shade="M-.01-.03H.29V.02H-.01ZM.1.23V.09h.09V.23ZM-.245-.07h.065V.05h-.065ZM-.035-.05H-.01V.23H-.035Z"
    light="M-.31-.17H-.02M-.12-.12H-.05M-.12-.08H-.05M-.12-.04H-.05M-.12.0H-.05M-.12.04H-.05M-.12.08H-.05M-.12.12H-.05M-.12.16H-.05M-.12.2H-.05M.21.06H.275M.21.1H.275M.21.14H.275M.21.18H.275M.01.06H.08M.01.1H.08M0-.055 .14-.18 .29-.045"
  />
)
export const Rampart = ({ fresh, ...at }: PieceProps) => {
  const d = 'M-.46.3V-.03h.11v.07h.1v-.07h.12v.07h.26v-.07h.12v.07h.1v-.07H.46V.3Z'
  return (
    <g transform={place(at, at.size)}>
      {fresh && <Fresh d={d} size={at.size} />}
      <path d={d} fill="#b7b2a6" stroke={INK} strokeWidth={round3(LINE / at.size)} strokeLinejoin="round" />
      <path
        d="M-.46.12H.46M-.46.21H.46M-.32.12V.21M-.1.12V.21M.12.12V.21M.34.12V.21M-.21.21V.3M.01.21V.3M.23.21V.3M-.21.04V.12M.01.04V.12M.23.04V.12"
        stroke={INK}
        strokeWidth=".018"
        strokeOpacity=".7"
        fill="none"
      />
    </g>
  )
}
export const Road = (props: PieceProps) => (
  <Solid {...props} d="M-.35-.075H.35V.075H-.35Z" shade="M-.35.03H.35V.075H-.35Z" />
)
export const Ship = (props: PieceProps) => (
  <Solid
    {...props}
    d="M-.33.06H-.02V.02H-.25Q-.25-.18-.06-.32V.02H-.01V-.4Q.27-.26.27.02H.02V.06H.34Q.3.23.16.23H-.18Q-.31.23-.33.06Z"
    shade="M-.31.14H.31Q.27.23.16.23H-.18Q-.28.23-.31.14Z"
    light="M.06-.3V-.02M.15-.23V-.02M-.13-.2V-.02"
  />
)

const SHIELD = 'M-.23-.23Q0-.32.23-.23V.03Q.22.22 0 .33-.22.22-.23.03Z'
const HATCH = Array.from({ length: 11 }, (_, i) => {
  const y = round(-0.23 + i * 0.045)
  return `M${i % 2 ? 0.05 : 0.02} ${y}H${y < 0.03 ? 0.2 : round(0.2 - (y - 0.03) * 0.65)}`
}).join('')
/** A Warden: one chevron for each level. A resting one is dark inside. */
export const Warden = ({
  level = 1,
  resting,
  gained = 0,
  whose = 'mine',
  fresh,
  ...at
}: PieceProps & { level?: number; resting?: boolean; gained?: number }) => {
  const { fill, shade, edge } = PAINT[whose]
  return (
    <g transform={place(at, at.size, at.turn)}>
      {fresh && <Fresh d={SHIELD} size={at.size} />}
      <path d={SHIELD} fill={fill} stroke={edge} strokeWidth={round3(LINE / at.size)} strokeLinejoin="round" />
      {resting ? (
        <path d={SHIELD} transform="scale(.7)" fill="#55505a" />
      ) : (
        <path d={HATCH} stroke={shade} strokeWidth=".022" />
      )}
      {Array.from({ length: level }, (_, i) => (
        <path
          key={i}
          d="M-.11.055 0-.05.11.055"
          transform={`translate(0 ${round((i - (level - 1) / 2) * 0.12)})`}
          fill="none"
          stroke={i < gained ? '#b8720a' : resting ? '#a79f90' : edge}
          strokeWidth=".055"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </g>
  )
}
/** The Bandit, as on the map. */
export const Bandit = ({ x, y, r }: At & { r: number }) => (
  <g transform={place({ x, y }, r)}>
    <circle cy=".1" r="1.08" fill="#0006" />
    <circle r="1" fill="#191720" stroke={GOLD} strokeWidth=".14" />
    <g fill="#f3e6c8">
      <GlyphAt name="bandit" size={1.36} />
    </g>
  </g>
)

// ---- Players and cards ----
const PENNANT = 'M-.5-.55H.5V.18L0 .6-.5.18Z'
const PERSON = 'M0-.4A.17.17 0 1 1 0-.06.17.17 0 1 1 0-.4ZM-.29.24Q-.28-.02 0-.02T.29.24L0 .47Z'
export const Player = ({
  points,
  whose = 'other',
  size,
  ...at
}: At & { size: number; points?: number; whose?: Whose }) => {
  const { fill, shade, edge } = PAINT[whose]
  return (
    <g transform={place(at, size)}>
      <path d={PENNANT} fill={fill} stroke={edge} strokeWidth={round3(LINE / size)} strokeLinejoin="round" />
      {points === undefined ? (
        <path d={PERSON} transform="translate(0 -.04) scale(.95)" fill={whose === 'mine' ? shade : '#b9ae97'} />
      ) : (
        <Digits n={points} y={0.2} size={0.78} fill={whose === 'mine' ? INK : IVORY} />
      )}
    </g>
  )
}

type CardProps = At & { w: number; turn?: number; faded?: boolean }
const Paper = ({ w, turn, faded, children, back, ...at }: CardProps & { children?: ReactNode; back?: string }) => (
  <g transform={place(at, w, turn)} opacity={faded ? 0.45 : 1}>
    <rect x="-.5" y="-.68" width="1" height="1.36" rx=".1" fill="#fbf4e2" stroke={INK} strokeWidth={round3(1.2 / w)} />
    {back && <rect x="-.4" y="-.58" width=".8" height="1.16" rx=".06" fill={back} />}
    {children}
  </g>
)
/** A resource or a commodity, with its seal. */
export const CardOf = ({ card, ...at }: CardProps & { card: Card }) => (
  <Paper {...at}>
    <circle r=".41" fill={CARD_COLOR[card]} />
    <g fill="#fff">
      <GlyphAt name={card} size={0.54} />
    </g>
  </Paper>
)
/** Any resource or commodity: its back. */
export const AnyCard = (at: CardProps) => (
  <Paper {...at} back="#41525b">
    <path d={hexagon(0.3)} fill="none" stroke="#d9c79c" strokeWidth=".07" />
    <path d={hexagon(0.12)} fill="#d9c79c" />
  </Paper>
)
const DECK = { science: '#2f5f93', trade: '#a1760f', politics: '#8a3547' }
export const ProgressBack = ({ deck, ...at }: CardProps & { deck: keyof typeof DECK }) => (
  <Paper {...at} back={DECK[deck]}>
    <g fill={IVORY}>
      <GlyphAt name={deck} size={0.6} />
    </g>
  </Paper>
)

/** A round seal, as in the hand of a player. */
export const SealOf = ({
  name,
  color,
  r,
  chosen,
  ...at
}: At & { name: GlyphName; color: string; r: number; chosen?: boolean }) => (
  <g transform={place(at, r)}>
    {chosen && <circle r="1.42" fill={GOLD} stroke={INK} strokeWidth=".14" />}
    <circle r="1" fill={color} stroke={INK} strokeWidth=".16" />
    <g fill="#fff">
      <GlyphAt name={name} size={1.25} />
    </g>
  </g>
)

const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]]
export const DieOf = ({
  n,
  omen,
  w,
  turn,
  fresh,
  ...at
}: CardProps & { n: number; omen?: boolean; fresh?: boolean }) => (
  <g transform={place(at, w, turn)}>
    {fresh && (
      <rect x="-.62" y="-.62" width="1.24" height="1.24" rx=".28" fill={GOLD} stroke={INK} strokeWidth=".045" />
    )}
    <rect
      x="-.5"
      y="-.5"
      width="1"
      height="1"
      rx=".19"
      fill={omen ? '#5f3f8f' : '#f7edd5'}
      stroke={INK}
      strokeWidth=".06"
    />
    <path d="M-.4.42H.4" stroke="#000" strokeOpacity=".25" strokeWidth=".06" strokeLinecap="round" />
    {PIPS[n]?.map((p) => (
      <circle
        key={p}
        cx={((p % 3) - 1) * 0.26}
        cy={(Math.floor(p / 3) - 1) * 0.26}
        r=".09"
        fill={omen ? '#fff' : INK}
      />
    ))}
  </g>
)

// ---- What happens ----
type ArrowProps = { from: Point; to: Point; bend?: number; w?: number }
/** From one place to another. `bend` moves its middle to the side. */
export const Arrow = ({ from, to, bend = 0, w = 3.4 }: ArrowProps) => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(dx, dy) || 1
  const middle: Point = [(from[0] + to[0]) / 2 - (dy / length) * bend, (from[1] + to[1]) / 2 + (dx / length) * bend]
  const tangent = Math.hypot(to[0] - middle[0], to[1] - middle[1]) || 1
  const [ux, uy] = [(to[0] - middle[0]) / tangent, (to[1] - middle[1]) / tangent]
  const color = '#fff8e4'
  const head = w * 2.4
  const [bx, by] = [to[0] - ux * head, to[1] - uy * head]
  const [sx, sy] = [-uy * w * 1.4, ux * w * 1.4]
  const line = `M${from.map(round).join(' ')}Q${middle.map(round).join(' ')} ${round(bx)} ${round(by)}`
  const tip = `M${round(bx + sx)} ${round(by + sy)}L${to.map(round).join(' ')}L${round(bx - sx)} ${round(by - sy)}Z`
  return (
    <g fill="none" strokeLinejoin="round">
      <path d={line} stroke={INK} strokeWidth={w + 2} />
      <path d={tip} fill={INK} stroke={INK} strokeWidth="2" />
      <path d={line} stroke={color} strokeWidth={w} />
      <path d={tip} fill={color} stroke={color} strokeWidth=".4" />
      <path
        d={`M${round(bx - ux)} ${round(by - uy)}L${round(bx + ux)} ${round(by + uy)}`}
        stroke={color}
        strokeWidth={w}
      />
    </g>
  )
}
export const Cross = ({ size, ...at }: At & { size: number }) => (
  <g transform={place(at, size)} fill="none" strokeLinecap="round">
    <path d="M-.5-.5.5.5M.5-.5-.5.5" stroke={IVORY} strokeWidth=".34" />
    <path d="M-.5-.5.5.5M.5-.5-.5.5" stroke={RED} strokeWidth=".19" />
  </g>
)
/** A price tag: 0 for free, -1 for cheaper. */
export const Tag = ({ price, x = 81, y = 81, size = 26 }: Partial<At> & { price: string; size?: number }) => (
  <g transform={place({ x, y }, size, -14)}>
    <path d="M-.66 0-.36-.4H.5V.4H-.36Z" fill={GOLD} stroke={INK} strokeWidth=".07" strokeLinejoin="round" />
    <circle cx="-.4" r=".075" fill={INK} />
    <Digits n={price} x={0.1} y={0.24} size={0.7} />
  </g>
)
export const Eye = ({ size, ...at }: At & { size: number }) => (
  <g transform={place(at, size)} stroke={INK} strokeLinejoin="round" strokeLinecap="round">
    <path d="M-.56 0Q0-.56.56 0 0 .56-.56 0Z" fill={IVORY} strokeWidth=".055" />
    <path d="M-.4-.03Q0-.36.4-.03" fill="none" strokeWidth=".02" />
    <circle r=".2" fill="#6d5a3a" strokeWidth=".04" />
    <circle r=".145" fill="none" stroke="#d9c79c" strokeWidth=".07" strokeDasharray=".02 .022" />
    <circle r=".09" fill={INK} stroke="none" />
  </g>
)
// Leaves along two branches, from the bottom up.
const LEAVES = [150, 128, 106, 84, 62, 40].flatMap((a) => [a, -a])
/** One Victory Point: a golden coin, with laurel around it. */
export const Medal = ({ r, ...at }: At & { r: number }) => (
  <g transform={place(at, r)}>
    <g fill={GOLD} stroke={INK} strokeWidth=".05">
      {LEAVES.map((a) => (
        <path
          key={a}
          d="M0 .3Q-.24 0 0-.3.24 0 0 .3Z"
          transform={`rotate(${a}) translate(0 -1.24) rotate(${a > 0 ? -58 : 58})`}
        />
      ))}
    </g>
    <circle r="1" fill={GOLD} stroke={INK} strokeWidth=".06" />
    <circle r=".88" fill="none" stroke="#7a4f0a" strokeWidth=".13" strokeDasharray=".035 .04" />
    <circle r=".77" fill="#ffe3a0" stroke="#7a4f0a" strokeWidth=".035" />
    <Digits n={1} y={0.42} size={1.2} fill="#3c2503" />
  </g>
)
/** Light behind something precious. */
export const Rays = ({ x, y }: At) => (
  <path
    d={Array.from({ length: 24 }, (_, i) => {
      const a = (i * Math.PI) / 12
      return [a, a + 0.13].map((b) => `${round(Math.cos(b) * 130)} ${round(Math.sin(b) * 130)}`).join('L')
    })
      .map((edge) => `M0 0L${edge}Z`)
      .join('')}
    transform={place({ x, y })}
    fill="#fff3cf"
    opacity=".17"
  />
)
/** The sign of a harbor for one type of card, as on the map. */
export const Rate = ({ r, card, ...at }: At & { r: number; card: Card }) => (
  <g transform={place(at, r)}>
    <circle r="1" fill="#14222a" stroke={INK} strokeWidth=".16" />
    <circle r=".97" fill="none" stroke="#d9b264" strokeWidth=".08" />
    <Digits n="2:1" y={-0.02} size={0.72} fill="#f3e6c8" />
    <circle cy=".43" r=".36" fill={CARD_COLOR[card]} />
    <g fill="#fff">
      <GlyphAt name={card} y={0.43} size={0.48} />
    </g>
  </g>
)
/** The Trader: its flag on the map, with its camel. */
export const Trader = ({ size, ...at }: At & { size: number }) => {
  const d = 'M-.3.42-.25.3H-.19V-.62H-.13L.5-.42-.13-.12V.3H-.07L-.02.42Z'
  return (
    <g transform={place(at, size)}>
      <Fresh d={d} size={size} />
      <path d={d} fill={IVORY} stroke={INK} strokeWidth={round3(LINE / size)} strokeLinejoin="round" />
      <path d="M-.13-.62V.3M-.27.36H-.05" stroke={INK} strokeWidth=".025" />
      <g fill={INK}>
        <GlyphAt name="place_merchant" x={0.05} y={-0.38} size={0.27} />
      </g>
    </g>
  )
}
/** The five levels of an improvement, as stairs. The next one is golden. */
export const Levels = ({ reached }: { reached: number }) => (
  <g strokeLinejoin="round">
    {[0, 1, 2, 3, 4].map((i) => {
      const [x, y] = [8 + i * 17, 84 - i * 10]
      return (
        <g key={i} stroke={INK} strokeWidth={LINE} strokeOpacity={i > reached ? 0.5 : 1}>
          <path d={`M${x} 95V${y}h17V95Z`} fill={i < reached ? IVORY : i === reached ? GOLD : '#0003'} />
          {i <= reached && (
            <path
              d={Array.from({ length: Math.floor((92 - y) / 3) }, (_, n) => `M${x + 10} ${y + 3 + n * 3}h5.5`).join('')}
              stroke="#8d774c"
              strokeWidth=".7"
            />
          )}
        </g>
      )
    })}
  </g>
)
/** What something costs, when it is not nothing: cards on a price tag. */
export const Price = ({ children }: { children: ReactNode }) => (
  <g>
    <path d="M3 76 13 59H96V95H13Z" fill={GOLD} stroke={INK} strokeWidth={LINE} strokeLinejoin="round" />
    <circle cx="11.5" cy="76.5" r="2" fill={INK} />
    {children}
  </g>
)
/** Compares two numbers. */
export const AtLeast = ({ x, y, size }: At & { size: number }) => (
  <path
    d="M-.35-.5.35-.18-.35.14M-.35.42H.35"
    transform={place({ x, y }, size)}
    fill="none"
    stroke={IVORY}
    strokeWidth=".17"
    strokeLinecap="round"
    strokeLinejoin="round"
  />
)
/** An open book. */
export const Treatise = ({ size, ...at }: At & { size: number }) => (
  <g transform={place(at, size)} strokeLinejoin="round">
    <path d="M0 .36Q-.24.25-.55.32V-.3H.55V.32Q.24.25 0 .36Z" fill={GOLD} stroke={INK} strokeWidth=".03" />
    <path d="M0 .3Q-.22.17-.49.25V-.35Q-.22-.42 0-.3Z" fill={IVORY} stroke={INK} strokeWidth=".025" />
    <path d="M0 .3Q.22.17.49.25V-.35Q.22-.42 0-.3Z" fill="#fff8e6" stroke={INK} strokeWidth=".025" />
    <path d="M-.02.25Q-.05.18-.05-.27M.02.25Q.05.18.05-.27" stroke="#bfa673" strokeWidth=".02" fill="none" />
    <path
      d="M.12-.26Q.27-.31.42-.28M.12-.18Q.27-.23.42-.2M.12-.1Q.27-.15.42-.12M.12-.02Q.27-.07.42-.04M.12.06Q.27.01.42.04M.12.14Q.27.09.42.12"
      stroke="#6d5a3a"
      strokeWidth=".022"
      fill="none"
    />
    <g transform="translate(-.27 -.07)" fill="none" stroke="#2f5f93" strokeWidth=".028">
      <path d={hexagon(0.16)} />
      <circle r=".16" />
      <path d="M0-.16V.16M-.139-.08.139.08M.139-.08-.139.08" strokeWidth=".016" />
    </g>
  </g>
)
/** A sealed charter. */
export const Charter = ({ size, ...at }: At & { size: number }) => (
  <g transform={place(at, size)} strokeLinejoin="round">
    <path d="M-.36-.4H.36V.4H-.36Z" fill={IVORY} stroke={INK} strokeWidth=".025" />
    <path d="M-.31-.33H.31V.36H-.31Z" fill="none" stroke="#8a3547" strokeWidth=".014" />
    <path d="M-.43-.5H.43V-.38H-.43ZM-.43.36H.43V.48H-.43Z" fill="#dfc994" stroke={INK} strokeWidth=".025" />
    <path
      d="M-.47-.52h.06v.16h-.06ZM.41-.52h.06v.16h-.06ZM-.47.34h.06V.5h-.06ZM.41.34h.06V.5h-.06Z"
      fill={GOLD}
      stroke={INK}
      strokeWidth=".02"
    />
    <g fill="#8a3547">
      <GlyphAt name="politics" y={-0.19} size={0.2} />
    </g>
    <path d="M-.24-.04H.24M-.24.03H.24M-.24.1H.24M-.24.17H.24" stroke="#6d5a3a" strokeWidth=".02" />
  </g>
)
/** The empty place where something stood. */
export const Gone = ({ size, ...at }: At & { size: number }) => (
  <path
    d={SHIELD}
    transform={place(at, size)}
    fill="#1d161080"
    stroke={IVORY}
    strokeWidth=".035"
    strokeDasharray=".07 .05"
  />
)
