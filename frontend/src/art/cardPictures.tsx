// One picture for each kind of progress card, made of the signs in signs.tsx. What matters most is at the top left:
// in the hand, the next card covers the rest.
import type { ReactNode } from 'react'
import { CARD_COLOR, EVENT_COLOR, type Card } from './icons'
import * as S from './signs'

const RESOURCES: Card[] = ['lumber', 'brick', 'wool', 'grain', 'ore']
const COMMODITIES: Card[] = ['paper', 'cloth', 'coin']

/** Buildings at a Tile bring 2 cards. */
const harvest = (land: 'fields' | 'mountains', card: Card) => (
  <>
    <S.Tile x={37} y={38} r={35} land={land} />
    <S.Village x={67} y={21} size={52} />
    <S.Arrow from={[26, 56]} to={[43, 82]} bend={8} />
    <S.CardOf card={card} x={60} y={77} w={25} turn={-5} />
    <S.CardOf card={card} x={83} y={77} w={25} turn={5} />
  </>
)

const SCIENCE = {
  set_dice: (
    <>
      <S.DieOf x={28} y={32} w={33} n={5} omen fresh />
      <S.DieOf x={73} y={32} w={33} n={6} fresh />
      <S.DieOf x={50} y={78} w={22} turn={16} n={0} />
      <S.SealOf x={50} y={78} r={6.6} name="politics" color={EVENT_COLOR.politics} />
      <S.Arrow from={[33, 66]} to={[36, 92]} bend={7} w={2.6} />
      <S.Arrow from={[67, 90]} to={[64, 64]} bend={7} w={2.6} />
    </>
  ),
  discount_improvement: (
    <>
      <S.Levels reached={3} />
      <S.SealOf x={67.5} y={27} r={11} name="science" color={EVENT_COLOR.science} />
      <S.Arrow from={[67.5, 52]} to={[67.5, 41]} w={2.8} />
      <S.CardOf card="paper" x={22} y={27} w={28} />
      <S.Tag price="−1" x={38} y={44} size={24} />
    </>
  ),
  free_wall: (
    <>
      <S.City x={46} y={36} size={92} />
      <S.Rampart x={46} y={52} size={84} fresh />
      <S.Tag price="0" />
    </>
  ),
  swap_numbers: (
    <>
      <S.Tile x={30} y={32} r={29} land="forest" plain />
      <S.Tile x={70} y={68} r={29} land="hills" plain />
      <S.Marker x={30} y={32} r={16} n={4} />
      <S.Marker x={70} y={68} r={16} n={10} />
      <S.Arrow from={[60, 16]} to={[83, 37]} bend={-9} />
      <S.Arrow from={[40, 84]} to={[17, 63]} bend={-9} />
    </>
  ),
  grain_harvest: harvest('fields', 'grain'),
  cheap_city: (
    <>
      <S.Village x={20} y={31} size={62} />
      <S.Arrow from={[37, 31]} to={[51, 31]} />
      <S.City x={74} y={32} size={62} fresh />
      <S.Price>
        <S.CardOf card="grain" x={28} y={77} w={21} />
        <S.CardOf card="ore" x={55} y={77} w={21} />
        <S.CardOf card="ore" x={80} y={77} w={21} />
      </S.Price>
    </>
  ),
  ore_harvest: harvest('mountains', 'ore'),
  vp_science: (
    <>
      <S.Rays x={50} y={40} />
      <S.Treatise x={50} y={38} size={82} />
      <S.Medal x={50} y={76} r={15} />
    </>
  ),
  free_roads: (
    <>
      <S.Tile x={38} y={46} r={35} land="forest" />
      <S.Road x={22.8} y={19.7} size={47} turn={-30} fresh />
      <S.Ship x={72} y={56} size={66} fresh />
      <S.Tag price="0" x={82} y={85} />
    </>
  ),
  free_promotions: (
    <>
      <S.Warden x={27} y={27} size={68} level={2} gained={1} fresh />
      <S.Warden x={72} y={27} size={68} level={3} gained={1} fresh />
      <S.Arrow from={[27, 69]} to={[27, 54]} />
      <S.Arrow from={[72, 69]} to={[72, 54]} />
      <S.Warden x={27} y={83} size={44} level={1} />
      <S.Warden x={72} y={83} size={44} level={2} />
      <S.Tag price="0" x={50} y={83} size={21} />
    </>
  ),
}
const TRADE = {
  commodity_exchange: (
    <>
      <S.CardOf card="lumber" x={20} y={27} w={27} />
      <S.Arrow from={[37, 27]} to={[51, 27]} />
      <S.Player x={85} y={22} size={22} />
      <S.Player x={63} y={22} size={22} />
      <S.Player x={74} y={31} size={24} />
      <S.CardOf card="cloth" x={76} y={75} w={27} />
      <S.Arrow from={[58, 75]} to={[42, 75]} />
      <S.Player whose="mine" x={21} y={75} size={32} />
    </>
  ),
  take_from_leader: (
    <>
      <S.Player points={9} x={20} y={24} size={34} />
      <S.CardOf card="ore" x={51} y={26} w={21} turn={-12} />
      <S.CardOf card="coin" x={67} y={23} w={21} />
      <S.CardOf card="wool" x={83} y={26} w={21} turn={12} />
      <S.Eye x={67} y={45} size={30} />
      <S.CardOf card="coin" x={63} y={80} w={21} turn={-4} />
      <S.CardOf card="ore" x={83} y={80} w={21} turn={4} />
      <S.Arrow from={[50, 80]} to={[36, 80]} />
      <S.Player whose="mine" points={6} x={20} y={78} size={28} />
    </>
  ),
  place_merchant: (
    <>
      <S.Tile x={42} y={53} r={38} land="pasture" />
      <S.Trader x={42} y={53} size={62} />
      <S.Village x={75} y={72} size={52} />
      <S.Medal x={83} y={22} r={10.5} />
    </>
  ),
  trade_rate_boost: (
    <>
      <S.Rate x={33} y={27} r={23} card="wool" />
      <S.CardOf card="wool" x={18} y={74} w={26} turn={-5} />
      <S.CardOf card="wool" x={38} y={74} w={26} turn={5} />
      <S.Arrow from={[54, 74]} to={[69, 74]} />
      <S.AnyCard x={84} y={74} w={24} />
    </>
  ),
  take_resource_type: (
    <>
      {RESOURCES.map((card, i) => (
        <S.SealOf
          key={card}
          name={card}
          color={CARD_COLOR[card]}
          chosen={card === 'brick'}
          x={12 + i * 19}
          y={13}
          r={6.8}
        />
      ))}
      {[18, 50, 82].map((x) => (
        <g key={x}>
          <S.Player x={x} y={38} size={20} />
          <S.CardOf card="brick" x={x - 5} y={64} w={15} turn={-6} />
          <S.CardOf card="brick" x={x + 6} y={64} w={15} turn={6} />
        </g>
      ))}
      <S.Arrow from={[18, 80]} to={[36, 90]} bend={-3} w={2.8} />
      <S.Arrow from={[82, 80]} to={[64, 90]} bend={3} w={2.8} />
      <S.Player whose="mine" x={50} y={88} size={20} />
    </>
  ),
  take_commodity_type: (
    <>
      {COMMODITIES.map((card, i) => (
        <S.SealOf
          key={card}
          name={card}
          color={CARD_COLOR[card]}
          chosen={card === 'cloth'}
          x={16 + i * 24}
          y={13}
          r={7.6}
        />
      ))}
      {[38, 62, 86].map((y) => (
        <g key={y}>
          <S.Player x={16} y={y} size={19} />
          <S.CardOf card="cloth" x={40} y={y} w={16} />
        </g>
      ))}
      <S.Arrow from={[53, 40]} to={[72, 51]} bend={-3} w={2.8} />
      <S.Arrow from={[53, 62]} to={[68, 62]} w={2.8} />
      <S.Arrow from={[53, 84]} to={[72, 73]} bend={3} w={2.8} />
      <S.Player whose="mine" x={83} y={62} size={24} />
    </>
  ),
}
const POLITICS = {
  remove_route: (
    <>
      <S.Tile x={42} y={50} r={36} land="hills" plain />
      <S.Road whose="other" x={27} y={23.5} size={46} turn={-30} />
      <S.Village whose="other" x={12} y={33} size={52} />
      <S.Road whose="other" x={63} y={21} size={50} turn={30} />
      <S.Cross x={80} y={18} size={16} />
      <S.Ship whose="other" x={68} y={72} size={62} />
      <S.Cross x={86} y={58} size={16} />
    </>
  ),
  steal_progress_card: (
    <>
      <S.Player x={19} y={23} size={32} />
      <S.ProgressBack deck="science" x={50} y={27} w={24} turn={-12} />
      <S.ProgressBack deck="politics" x={84} y={27} w={24} turn={12} />
      <S.ProgressBack deck="trade" x={67} y={24} w={24} />
      <S.Eye x={67} y={46} size={32} />
      <S.ProgressBack deck="trade" x={68} y={79} w={25} />
      <S.Arrow from={[52, 79]} to={[37, 79]} />
      <S.Player whose="mine" x={20} y={77} size={30} />
    </>
  ),
  activate_all_knights: (
    <>
      {[20, 50, 80].map((x, i) => (
        <g key={x}>
          <S.Warden x={x} y={19} size={46} level={i + 1} resting />
          <S.Arrow from={[x, 37]} to={[x, 51]} w={2.8} />
          <S.Warden x={x} y={73} size={48} level={i + 1} fresh />
        </g>
      ))}
      <S.Tag price="0" x={65} y={43} size={16} />
    </>
  ),
  force_displace: (
    <>
      <S.Tile x={74} y={67} r={30} land="pasture" />
      <S.Gone x={48} y={49} size={54} />
      <S.Road x={48} y={69} size={48} turn={90} />
      <S.Road x={62} y={90} size={48} turn={30} />
      <S.Arrow from={[52, 52]} to={[37, 39]} w={4.2} />
      <S.Warden whose="other" x={21} y={24} size={68} level={2} />
    </>
  ),
  robber_tax: (
    <>
      <S.Tile x={48} y={42} r={33} land="forest" plain />
      <S.Bandit x={48} y={42} r={17} />
      <S.Village whose="other" x={19} y={26} size={50} />
      <S.City whose="other" x={79} y={26} size={50} />
      <S.Arrow from={[20, 42]} to={[34, 82]} bend={12} />
      <S.Arrow from={[80, 42]} to={[66, 82]} bend={-12} />
      <S.AnyCard x={16} y={62} w={18} turn={-8} />
      <S.AnyCard x={84} y={62} w={18} turn={8} />
      <S.Player whose="mine" x={50} y={83} size={24} />
    </>
  ),
  vp_politics: (
    <>
      <S.Rays x={50} y={42} />
      <S.Charter x={50} y={42} size={76} />
      <S.Medal x={50} y={77} r={15} />
    </>
  ),
  defect_knight: (
    <>
      <S.Warden whose="other" x={27} y={30} size={74} level={2} />
      <S.Cross x={38} y={43} size={20} />
      <S.Arrow from={[50, 20]} to={[73, 40]} bend={-9} />
      <S.Warden x={71} y={69} size={76} level={2} fresh />
    </>
  ),
  leader_gifts: (
    <>
      {[
        { x: 22, points: 9 },
        { x: 78, points: 8 },
      ].map(({ x, points }) => (
        <g key={x}>
          <S.Player points={points} x={x} y={21} size={30} />
          <S.AnyCard x={x - 8} y={56} w={19} turn={-5} />
          <S.AnyCard x={x + 9} y={56} w={19} turn={5} />
        </g>
      ))}
      <S.Arrow from={[18, 75]} to={[33, 88]} bend={-4} />
      <S.Arrow from={[82, 75]} to={[67, 88]} bend={4} />
      <S.Player whose="mine" points={6} x={50} y={81} size={27} />
    </>
  ),
  leaders_discard: (
    <>
      <S.Player points={9} x={17} y={21} size={25} />
      <S.Player points={7} x={45} y={21} size={25} />
      <S.AtLeast x={65} y={20} size={12} />
      <S.Player whose="mine" points={7} x={85} y={21} size={22} />
      <S.AnyCard x={16} y={66} w={23} />
      <S.AnyCard x={38} y={66} w={23} />
      <S.AnyCard x={63} y={70} w={23} turn={7} faded />
      <S.AnyCard x={83} y={73} w={23} turn={13} faded />
      <S.Cross x={73} y={71} size={24} />
    </>
  ),
}

type Picture = { deck: 'science' | 'trade' | 'politics'; drawing: ReactNode }
const inDeck = (deck: Picture['deck'], drawings: Record<string, ReactNode>): [string, Picture][] =>
  Object.entries(drawings).map(([type, drawing]) => [type, { deck, drawing }])
export const CARD_PICTURES = new Map([
  ...inDeck('science', SCIENCE),
  ...inDeck('trade', TRADE),
  ...inDeck('politics', POLITICS),
])
