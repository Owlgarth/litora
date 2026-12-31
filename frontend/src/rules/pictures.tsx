// The picture of each topic. Mostly a small map that shows the rule: a tick is allowed, a cross is not.
import type { ReactNode } from 'react'
import { Art } from '../art/Art'
import { CardIcon, Die, EventIcon, Glyph } from '../art/icons'
import type { Piece } from '../board/pieces'
import { corner, hex, MiniMap, OnePiece, side, type Spot } from './MiniMap'

const at = (kind: Piece['kind'], place: string, seat = 0, more: Partial<Piece> = {}): Piece => ({
  kind,
  at: place,
  seat,
  ...more,
})
const THREE: Spot[] = [
  [0, 0, 'forest', 8],
  [1, 0, 'mountains', 5],
  [0, 1, 'fields', 6],
]
const FOUR: Spot[] = [...THREE, [1, -1, 'pasture', 10]]

const Row = ({ children }: { children: ReactNode }) => <div className="picture-row">{children}</div>
const Arrow = () => <b className="to-there">→</b>

export const PICTURES = {
  goal: () => (
    <Row>
      <OnePiece kind="settlement" />
      <OnePiece kind="city" />
      <OnePiece kind="city" capital="trade" />
      <Glyph name="route" size={46} />
      <Glyph name="laurel" size={46} />
    </Row>
  ),
  map: () => (
    <MiniMap spots={THREE}>
      {({ edges, vertices }) => {
        const path = edges.get(side(0, 0, 'E'))
        const crossing = vertices.get(corner(0, 0, 'SE'))
        const [a, b] = path?.ends.map((end) => vertices.get(end)) ?? []
        return (
          <g stroke="#ffd778" strokeLinecap="round" strokeWidth=".14" fill="#ffd778">
            {a && b && <path d={`M${a.x} ${a.y + 0.22}L${b.x} ${b.y - 0.3}`} />}
            <circle cx={crossing?.x} cy={crossing?.y} r=".15" stroke="#241b12" strokeWidth=".04" />
          </g>
        )
      }}
    </MiniMap>
  ),
  setup: () => (
    <MiniMap
      spots={FOUR}
      pieces={[
        at('road', side(0, 0, 'NE')),
        at('settlement', corner(0, 0, 'N')),
        at('road', side(0, 1, 'NE')),
        at('city', corner(0, 0, 'SE')),
      ]}
    />
  ),
  turn: () => (
    <Row>
      <Die n={3} omen size={44} />
      <Die n={5} size={44} />
      <Arrow />
      <Glyph name="hand" size={44} />
      <Arrow />
      <Glyph name="overview" size={44} />
    </Row>
  ),
  dice: () => (
    <Row>
      <Die n={3} omen size={52} />
      <Die n={5} size={52} />
      <b className="big">= 8</b>
      <EventIcon event="ship" size={44} />
      <EventIcon event="science" size={44} />
      <EventIcon event="trade" size={44} />
      <EventIcon event="politics" size={44} />
    </Row>
  ),
  harvest: () => (
    <>
      <MiniMap
        spots={FOUR}
        pieces={[at('settlement', corner(0, 0, 'NW'), 1), at('city', corner(0, 0, 'SE'))]}
        around={0.3}
      />
      <Row>
        <b className="big">8:</b>
        <OnePiece kind="settlement" seat={1} />
        <CardIcon card="lumber" size={36} />
        <OnePiece kind="city" />
        <CardIcon card="lumber" size={36} />
        <CardIcon card="paper" size={36} />
      </Row>
    </>
  ),
  road: () => (
    <MiniMap
      spots={[...FOUR, [2, -1, 'hills', 4]]}
      pieces={[
        ...[side(0, 0, 'W'), side(0, 0, 'NW'), side(0, 0, 'NE'), side(1, 0, 'NW'), side(1, 0, 'NE')].map((path) =>
          at('road', path),
        ),
        at('settlement', corner(0, 0, 'SW')),
        at('settlement', corner(1, 0, 'NE'), 1),
      ]}
      bad={[side(1, 0, 'E')]}
      good={[side(0, 0, 'SW')]}
    />
  ),
  village: () => (
    <MiniMap
      spots={FOUR}
      pieces={[
        at('settlement', corner(0, 0, 'N')),
        at('road', side(0, 0, 'NE')),
        at('road', side(0, 0, 'E')),
        at('road', side(0, 0, 'SE')),
      ]}
      bad={[corner(0, 0, 'NE')]}
      good={[corner(0, 0, 'SE')]}
    />
  ),
  city: () => (
    <Row>
      <OnePiece kind="settlement" />
      <CardIcon card="grain" size={34} />
      <CardIcon card="grain" size={34} />
      <CardIcon card="ore" size={34} />
      <CardIcon card="ore" size={34} />
      <CardIcon card="ore" size={34} />
      <Arrow />
      <OnePiece kind="city" />
    </Row>
  ),
  rampart: () => (
    <Row>
      <OnePiece kind="city" />
      <b className="big">7</b>
      <Arrow />
      <OnePiece kind="city" wall />
      <b className="big">9</b>
    </Row>
  ),
  ship: () => (
    <MiniMap
      spots={[
        [0, 0, 'forest', 8],
        [0, 1, 'fields', 6],
        [1, 0, 'sea'],
        [1, -1, 'sea'],
        [0, 2, 'sea'],
        [1, 1, 'sea'],
        [2, -1, 'sea'],
        [2, 0, 'pasture', 5],
        [2, 1, null],
      ]}
      pieces={[
        at('settlement', corner(0, 0, 'SE')),
        at('road', side(0, 0, 'SE')),
        at('ship', side(1, 0, 'SW')),
        at('ship', side(1, 0, 'SE')),
      ]}
    />
  ),
  islands: () => (
    <MiniMap
      spots={[
        [0, 0, 'gold', 4],
        [1, 0, null],
        [0, 1, 'pasture', 9],
        [-1, 1, 'sea'],
        [-1, 0, 'sea'],
        [-1, 2, 'sea'],
        [-2, 1, 'sea'],
        [-2, 2, 'sea'],
        [0, -1, 'sea'],
        [1, -1, 'sea'],
      ]}
      pieces={[at('ship', side(-1, 1, 'NW')), at('ship', side(-1, 1, 'NE')), at('settlement', corner(0, 0, 'SW'))]}
      pirate={hex(0, -1)}
      around={1.3}
    />
  ),
  trade: () => (
    <>
      <MiniMap
        spots={[
          [0, 0, 'forest', 8],
          [0, 1, 'fields', 6],
          [1, 0, 'sea'],
          [1, -1, 'sea'],
          [1, 1, 'sea'],
        ]}
        harbors={[{ edge: side(0, 0, 'E'), type: 'wool' }]}
        pieces={[at('settlement', corner(0, 0, 'SE')), at('road', side(0, 0, 'SE'))]}
        around={1}
      />
      <Row>
        <CardIcon card="wool" size={36} />
        <CardIcon card="wool" size={36} />
        <Arrow />
        <CardIcon card="ore" size={36} />
      </Row>
    </>
  ),
  improve: () => (
    <Row>
      <OnePiece kind="city" capital="science" />
      <EventIcon event="science" size={40} />
      <OnePiece kind="city" capital="trade" />
      <EventIcon event="trade" size={40} />
      <OnePiece kind="city" capital="politics" />
      <EventIcon event="politics" size={40} />
    </Row>
  ),
  wardens: () => (
    <Row>
      {[1, 2, 3].map((level) => (
        <span key={level} className="pair">
          <OnePiece kind="knight" level={level} />
          <OnePiece kind="knight" level={level} active />
        </span>
      ))}
    </Row>
  ),
  raiders: () => (
    <Row>
      <Glyph name="raiders" size={62} />
      <OnePiece kind="city" />
      <OnePiece kind="city" seat={1} />
      <OnePiece kind="city" seat={2} />
      <b className="big">3 : 3</b>
      <OnePiece kind="knight" level={2} active />
      <OnePiece kind="knight" level={1} active seat={1} />
    </Row>
  ),
  seven: () => (
    <MiniMap
      spots={[
        [0, 0, 'desert'],
        [1, 0, 'mountains', 5],
        [2, -1, 'fields', 6],
        [1, -1, 'pasture', 10],
        [2, 0, 'forest', 3],
      ]}
      pieces={[at('city', corner(2, -1, 'N'), 1), at('settlement', corner(2, -1, 'SE'), 2)]}
      robber={hex(2, -1)}
      arrow={[hex(0, 0), side(2, -1, 'W')]}
    />
  ),
  progress: () => (
    <Row>
      <Art name="activate_all_knights" />
      <Art name="place_merchant" />
      <Art name="free_roads" />
    </Row>
  ),
  player: () => (
    <Row>
      {(
        [
          ['hand', 6],
          ['progress', 2],
          ['shield', 3],
          ['route', 7],
        ] as const
      ).map(([glyph, count]) => (
        <span key={glyph} className="pair">
          <Glyph name={glyph} size={36} />
          <b className="big">{count}</b>
        </span>
      ))}
    </Row>
  ),
} satisfies Record<string, () => ReactNode>
