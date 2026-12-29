// Square illustrations drawn in code: ink lines and flat washes on a 120 x 120 grid, like the Drawn board.
import type { ReactNode } from 'react'

const INK = '#38271a',
  PAPER = '#fbf1d6',
  MINE = 'var(--mine)'
type At = { x: number; y: number; s?: number }
const G = ({ x, y, s = 1, r = 0, children }: At & { r?: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>{children}</g>
)

const Scene = ({ sky = '#cfe3dc', sun, children }: { sky?: string; sun?: [number, number]; children: ReactNode }) => (
  <>
    <path d="M0 0h120v120H0z" fill={sky} stroke="none" />
    <path d="M0 22q30-8 60 0t60-2v14q-30 8-60 1t-60 3z" fill="#fff" opacity=".35" stroke="none" />
    {sun && (
      <g stroke="#d98a1c">
        <circle cx={sun[0]} cy={sun[1]} r="10" fill="#fbd05c" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <path key={a} d="M0-14v-5" transform={`translate(${sun[0]} ${sun[1]}) rotate(${a})`} />
        ))}
      </g>
    )}
    {children}
  </>
)
const Hill = ({ d, fill }: { d: string; fill: string }) => <path d={d} fill={fill} />
const Cloud = (p: At) => (
  <G {...p}>
    <path d="M-16 6a7 7 0 0 1 2-13 10 10 0 0 1 18-2 8 8 0 0 1 10 14z" fill="#fffdf6" />
  </G>
)
const Tree = (p: At) => (
  <G {...p}>
    <path d="M-2 0v-9h4v9z" fill="#8a5c38" />
    <path d="M-3-7a8 8 0 0 1-6-12 9 9 0 0 1 17-3 8 8 0 0 1-3 15z" fill="#6ba34f" />
    <path d="M2-12l4-5M-1-15l3-4" />
  </G>
)
const Wheat = (p: At) => (
  <G {...p}>
    <path d="M0 0v-30" />
    <path
      d="M0-30c-4-4-4-9 0-13 4 4 4 9 0 13zM0-20c-6 0-9-4-9-9 6 0 9 4 9 9zM0-20c6 0 9-4 9-9-6 0-9 4-9 9zM0-10c-6 0-9-4-9-9 6 0 9 4 9 9zM0-10c6 0 9-4 9-9-6 0-9 4-9 9z"
      fill="#f3b62a"
    />
  </G>
)
const House = ({ roof = '#b14522', ...p }: At & { roof?: string }) => (
  <G {...p}>
    <path d="M-14 0v-17h28V0z" fill={PAPER} />
    <path d="M-18-16 0-31l18 15z" fill={roof} />
    <path d="M-3 0v-9h7v9M-10-6v-5h4v5zM8-6v-5h3" />
    <path d="M-9-20l9-7M-3-19l8-6" opacity=".6" />
  </G>
)
const Tower = ({ roof = '#b14522', ...p }: At & { roof?: string }) => (
  <G {...p}>
    <path d="M-9 0v-42H9V0z" fill="#e6d6b0" />
    <path d="M-13-41 0-62l13 21z" fill={roof} />
    <path d="M-3-26v-7h6v7zM-9-12h5M4-18h5M-9-22h3" />
  </G>
)
const Wall = ({ w, ...p }: At & { w: number }) => (
  <G {...p}>
    <path d={`M0 0v-20h${w}V0zM0-20v-6h7v6M${w / 2 - 4}-20v-6h8v6M${w - 7}-20v-6h7v6`} fill="#bdb7bf" />
    <path d={`M0-10h${w}M${w * 0.25}-10v10M${w * 0.6}-10v10M${w * 0.4}-20v10M${w * 0.8}-20v10`} opacity=".7" />
  </G>
)
const Guard = ({ tunic = MINE, crest, crown, ...p }: At & { tunic?: string; crest?: boolean; crown?: boolean }) => (
  <G {...p}>
    <path d="M15 2V-58" strokeWidth="2.6" />
    <path d="M15-70l-5 12h10z" fill="#d9d7de" />
    <path d="M-6 0v-12M6 0v-12" strokeWidth="4" />
    <path d="M-13-10-8-36H8l5 26z" fill={tunic} />
    <path d="M-10-20h20" />
    <circle cy="-43" r="8" fill="#f0c9a0" />
    <path d="M-9-43a9 10 0 0 1 18 0z" fill="#a9a5b0" />
    <path d="M0-53v-3" />
    {crest && <path d="M-2-53c-8-3-12 1-13 7 5-3 9-3 13-1zM0-54c0-7 5-9 9-8-1 4-4 7-7 8z" fill="#c8392b" />}
    {crown && <path d="M-8-51v-9l5 4 3-6 3 6 5-4v9z" fill="#fbd05c" />}
    <path d="M-20-33h16v10c0 7-5 10-8 12-3-2-8-5-8-12z" fill="#e6d6b0" />
    <path d="M-12-33v21M-20-25h16" />
    <path d="M8-32l7 6" strokeWidth="3" />
  </G>
)
const Ship = ({ sail = MINE, ...p }: At & { sail?: string }) => (
  <G {...p}>
    <path d="M-30-12h60l-9 15h-42z" fill="#8a5c38" />
    <path d="M-26-6h52" />
    <path d="M0-12v-48" strokeWidth="2.6" />
    <path d="M-22-54Q0-47 22-54v32Q0-15-22-22z" fill={sail} />
    <path d="M-22-38q22 7 44 0" opacity=".5" />
    <path d="M0-60l11 4-11 4z" fill="#c8392b" />
  </G>
)
const Sea = ({ y = 80 }: { y?: number }) => (
  <>
    <path d={`M0 ${y}q10-5 20 0t20 0 20 0 20 0 20 0 20 0V120H0z`} fill="#4d9aa3" />
    <path d={`M8 ${y + 14}q7-4 14 0t14 0M62 ${y + 20}q7-4 14 0t14 0M22 ${y + 30}q7-4 14 0`} stroke="#d6efe9" />
  </>
)
const Coins = (p: At) => (
  <G {...p}>
    {[0, -5, -10].map((y) => (
      <g key={y}>
        <path d={`M-10 ${y}v-4h20v4a10 4 0 0 1-20 0z`} fill="#e5a91f" />
        <ellipse cy={y - 4} rx="10" ry="4" fill="#fbd05c" />
      </g>
    ))}
  </G>
)
const Person = ({ coat, x, y, s }: At & { coat: string }) => (
  <G x={x} y={y} s={s}>
    <path d="M-13 0c0-20 4-27 13-27s13 7 13 27z" fill={coat} />
    <circle cy="-34" r="8" fill="#f0c9a0" />
  </G>
)

const ART = {
  // ---- progress cards ----
  free_roads: (
    <Scene sun={[96, 24]}>
      <Hill d="M0 62q30-22 62-4t58-8v70H0z" fill="#a9cf78" />
      <Hill d="M0 84q40-16 120 2v34H0z" fill="#8bbb58" />
      <path d="M44 120q-6-20 16-30t8-22q-6-6 6-13h5q-9 8-1 14 14 13-8 25-13 8 2 26z" fill="#e9d29d" />
      <path d="M58 112l3-6M62 98l6-4M76 84l1-5" strokeDasharray="4 4" />
      <Tree x={20} y={76} s={1.2} />
      <Tree x={104} y={86} s={1.3} />
      <Tree x={10} y={106} s={1.4} />
      <G x={86} y={118}>
        <path d="M-2 0v-34h4V0z" fill="#8a5c38" />
        <path d="M-16-34h24l7 6-7 6h-24z" fill="#e3bd86" />
        <path d="M14-18h-22l-6 5 6 5h22z" fill="#e3bd86" />
      </G>
    </Scene>
  ),
  grain_harvest: (
    <Scene sky="#f8e3ae" sun={[24, 26]}>
      <Hill d="M0 66q60-18 120 0v54H0z" fill="#efb93e" />
      <path d="M10 74q50-12 104 2M4 86q56-14 114 2" opacity=".5" />
      {[14, 30, 92, 108].map((x, i) => (
        <Wheat key={x} x={x} y={112} s={0.9 + (i % 2) * 0.2} />
      ))}
      <G x={61} y={108} s={1.35}>
        <path d="M-16 0c-6-16 4-22 6-28h20c2 6 12 12 6 28z" fill="#e6cf98" />
        <path d="M-10-28c-6-7-3-12 1-11 4-5 14-5 18 0 4-1 7 4 1 11z" fill="#fbd05c" />
        <path d="M-11-28h22" strokeWidth="3" stroke="#a63a12" />
        <path d="M0-6v-14M0-14c-5 0-6-4-6-6 4 0 6 2 6 6zM0-14c5 0 6-4 6-6-4 0-6 2-6 6z" />
      </G>
    </Scene>
  ),
  activate_all_knights: (
    <Scene sky="#f3cfa9">
      <Hill d="M0 88q60-14 120 0v32H0z" fill="#a9cf78" />
      <path d="M60 58 4 4h28zM60 58 48 0h24zM60 58 88 4h28z" fill="#fbe3bd" stroke="none" opacity=".8" />
      <Guard x={26} y={106} s={0.92} />
      <Guard x={90} y={106} s={0.92} />
      <Guard x={58} y={114} s={1.12} crest />
    </Scene>
  ),
  trade_rate_boost: (
    <Scene sky="#bfe0e4">
      <Cloud x={26} y={26} />
      <path d="M66 20q22-12 32 0t-10 12M54 32q20-6 26 2" stroke="#fff" strokeWidth="3" />
      <Sea y={86} />
      <Ship x={58} y={92} s={1.2} sail="#f0a52c" />
      <G x={58} y={48}>
        <path d="M0-7v16M-7-3H7M-7-3l-3 7h6zM7-3l-3 7h6z" />
      </G>
    </Scene>
  ),
  discount_improvement: (
    <Scene>
      <Hill d="M0 92h120v28H0z" fill="#d9c08a" />
      <path d="M58 96V44h38v52z" fill="#e6d6b0" />
      <path d="M58 60h38M58 76h38M72 44v16M84 60v16M70 76v20" opacity=".6" />
      <path d="M52 96V30M102 96V30M46 58h62M46 34h62" stroke="#8a5c38" strokeWidth="3" />
      <path d="M46 34 62 14M54 14h34M84 14v16" stroke="#8a5c38" strokeWidth="3" />
      <path d="M78 30h12v9H78z" fill="#cd5a33" />
      <Person x={28} y={110} coat="#3f7f9a" s={1.3} />
      <path d="M16 62a12 9 0 0 1 24 0z" fill="#fbd05c" />
      <path d="M13 62h30" />
      <path d="M40 88l14-8" strokeWidth="3" />
      <G x={56} y={78} r={30}>
        <path d="M-3 12V-6h5v18z" fill="#8a5c38" />
        <path d="M-9-6v-7H9v7z" fill="#96919c" />
      </G>
    </Scene>
  ),
  place_merchant: (
    <Scene sun={[100, 22]}>
      <Hill d="M0 90q60-10 120 0v30H0z" fill="#e6cf98" />
      <path d="M24 98V48M96 98V48" strokeWidth="3" />
      <path d="M16 50 28 28h64l12 22z" fill={PAPER} />
      {[0, 2, 4].map((i) => (
        <path
          key={i}
          d={`M${16 + i * 14.67} 50l${(12 - i * 0.4).toFixed(1)}-22h10.7l${(i * 1.6 - 5).toFixed(1)} 22z`}
          fill="#c8392b"
        />
      ))}
      <path d="M16 50q7 9 14.7 0 7 9 14.7 0 7 9 14.7 0 7 9 14.7 0 7 9 14.7 0 7 9 14.7 0" fill={PAPER} />
      <Person x={60} y={92} coat="#7c2a78" />
      <path d="M50 55q10-9 20 0l-3-8H53z" fill="#fbd05c" />
      <path d="M18 80h84v24H18z" fill="#b98a55" />
      <path d="M18 88h84" />
      <Coins x={34} y={78} s={0.8} />
      <path d="M76 79c-6-8 0-12 4-12s10 4 4 12z" fill="#93c14e" />
      <path d="M88 79v-11h10v11z" fill="#c58be0" />
    </Scene>
  ),
  steal_progress_card: (
    <Scene sky="#4b4a6b">
      <circle cx="92" cy="26" r="12" fill="#fbf1d6" />
      <circle cx="87" cy="23" r="11" fill="#4b4a6b" stroke="none" />
      {(
        [
          [20, 18],
          [44, 30],
          [66, 14],
          [108, 52],
        ] as [number, number][]
      ).map(([x, y]) => (
        <path key={x} d={`M${x} ${y - 3}v6M${x - 3} ${y}h6`} stroke="#fbf1d6" />
      ))}
      <path d="M0 78h120v42H0z" fill="#353349" />
      <path d="M24 120c0-44 12-62 34-62s34 18 34 62z" fill="#6b5a86" />
      <path d="M36 68c2-28 42-28 44 0-4 16-40 16-44 0z" fill="#54466c" />
      <path d="M42 66c4-14 28-14 32 0-4 9-28 9-32 0z" fill="#1f1b2b" />
      <path d="M48 65q4-4 8 0-4 3-8 0zM60 65q4-4 8 0-4 3-8 0z" fill="#fbd05c" />
      <G x={84} y={100} r={14}>
        <path d="M-13-17h26v34h-26z" fill="#f6e3b4" />
        <path d="M-7-9H7M-7-2H7M-7 5H3" />
        <circle cx="6" cy="12" r="4" fill="#c8392b" />
      </G>
      <path d="M70 108q4-7 11-4" strokeWidth="5" stroke="#f0c9a0" />
    </Scene>
  ),
  leader_gifts: (
    <Scene sky="#e9c7a4">
      <path d="M8 0v40q-6-10-8-8V0zM112 0v40q6-10 8-8V0z" fill="#a63a5a" />
      <path d="M8 4q52 26 104 0" stroke="#a63a5a" strokeWidth="3" />
      <Person x={60} y={78} coat="#a63a5a" s={1.2} />
      <G x={60} y={26}>
        <path d="M-10 6V-6l6 5 4-8 4 8 6-5V6z" fill="#fbd05c" />
      </G>
      <path d="M56 38h1M64 38h1M57 43q3 3 6 0" />
      <path d="M6 78h108v12H6z" fill={PAPER} />
      <path d="M6 90q9 8 18 0t18 0 18 0 18 0 18 0 18 0v30H6z" fill={PAPER} />
      <ellipse cx="60" cy="78" rx="19" ry="5" fill="#d9d7de" />
      <path d="M46 76c0-12 28-12 28 0z" fill="#b5652c" />
      <path d="M74 72l7-5" strokeWidth="3" />
      <path d="M20 78v-7M14 58h12c0 9-2 13-6 13s-6-4-6-13zM15 78h10" fill="#fbd05c" />
      <path d="M88 78c-3-9 1-12 5-9 4-3 9 0 5 9z" fill="#c8392b" />
      <path d="M99 78c-2-7 1-9 4-7 4-2 7 0 4 7z" fill="#93c14e" />
    </Scene>
  ),
  set_dice: (
    <Scene sky="#d9c7e6" sun={[22, 24]}>
      <Hill d="M0 92h120v28H0z" fill="#2f6f66" />
      <G x={42} y={74} r={-14}>
        <path d="M-19-19h38v38h-38z" fill="#7a2f8f" />
        <circle cx="-9" cy="-9" r="3.6" fill="#fff" />
        <circle cx="9" cy="-9" r="3.6" fill="#fff" />
        <circle cx="-9" cy="9" r="3.6" fill="#fff" />
        <circle cx="9" cy="9" r="3.6" fill="#fff" />
        <circle r="3.6" fill="#fff" />
      </G>
      <G x={84} y={82} r={11}>
        <path d="M-18-18h36v36h-36z" fill="#fffaf0" />
        <circle cx="-8" cy="-8" r="3.4" fill="#38271a" />
        <circle r="3.4" fill="#38271a" />
        <circle cx="8" cy="8" r="3.4" fill="#38271a" />
      </G>
      <path d="M58 40l4-10 4 10 10 1-8 7 3 10-9-6-9 6 3-10-8-7z" fill="#fbd05c" />
      <path d="M84 26v8M80 30h8M100 44v6M97 47h6" stroke="#fff" strokeWidth="2.4" />
    </Scene>
  ),
  free_wall: (
    <Scene sun={[98, 22]}>
      <Hill d="M0 96q60-10 120 0v24H0z" fill="#a9cf78" />
      <Wall x={8} y={104} w={62} s={1.35} />
      <path d="M92 78h22v11H92zM88 89h22v11H88zM94 100h22v11H94z" fill="#bdb7bf" />
      <Person x={76} y={112} coat="#3f7f9a" s={1.1} />
      <path d="M88 92l12-20" strokeWidth="3.4" stroke="#8a5c38" />
      <path d="M94 66h15v9H94z" fill="#96919c" />
    </Scene>
  ),
  swap_numbers: (
    <Scene sky="#e8dcc0">
      <path d="M10 24q24-9 50 0t50 0v76q-24 9-50 0t-50 0z" fill="#f6e3b4" />
      <path d="M60 24v76M20 40q10 12 26 4t14 10M22 84q12-14 30-6" opacity=".45" strokeDasharray="4 4" />
      <circle cx="36" cy="62" r="13" fill="#fffaf0" />
      <circle cx="86" cy="62" r="13" fill="#fffaf0" />
      <path d="M40 56h-7v6q8-2 8 3t-9 4M82 57q8-2 8 4t-8 7h9" strokeWidth="2.6" stroke="#b3261e" />
      <path
        d="M42 42q18-14 36 0M78 42l-8-1M78 42l1-8M80 84q-18 14-36 0M44 84l8 1M44 84l-1 8"
        stroke="#0b7a6e"
        strokeWidth="3"
      />
    </Scene>
  ),
  cheap_city: (
    <Scene sky="#d9dfe0">
      <Hill d="M0 96q60-10 120 0v24H0z" fill="#a9cf78" />
      <Tower x={26} y={100} s={1.05} roof={MINE} />
      <House x={52} y={104} s={1.1} roof={MINE} />
      <G x={84} y={66} r={5}>
        <path d="M-22-34h44v66h-44z" fill="#f6e3b4" />
        <path d="M-22-34q-6 5 0 10M22 32q6-5 0-10" />
        <path d="M-14-22h28M-14-13h28M-14-4h20M-14 5h24" />
        <circle cx="6" cy="20" r="8" fill="#c8392b" />
        <path d="M2 27l-3 10 7-4 6 4-2-11" fill="#c8392b" />
      </G>
    </Scene>
  ),
  ore_harvest: (
    <Scene sky="#4a4650">
      <path d="M0 0h120v120H0z" fill="#5e5966" stroke="none" />
      <path d="M14 120V60q0-42 46-42t46 42v60z" fill="#2b2430" />
      <path d="M20 120V62h9v58M91 120V62h9v58M18 50h84v10H18z" fill="#8a5c38" />
      <path d="M34 112h52M40 112l-4 8M60 112v8M80 112l4 8" stroke="#a9a5b0" />
      <path d="M38 86h44l-5 20H43z" fill="#8a5c38" />
      <path d="M42 86l6-13 9-3 7 6 9-3 7 13z" fill="#a7a3ae" />
      <circle cx="49" cy="108" r="5" fill="#96919c" />
      <circle cx="71" cy="108" r="5" fill="#96919c" />
      <G x={96} y={36}>
        <path d="M-5 0h10v13H-5z" fill="#fbd05c" />
        <path d="M-6 0 0-7 6 0" />
      </G>
      <path d="M22 34l8 6M26 28l5 8" stroke="#d9d7de" strokeWidth="2.6" />
    </Scene>
  ),
  free_promotions: (
    <Scene sky="#3b2f36">
      <path d="M0 96h120v24H0z" fill="#6b4526" />
      <path d="M6 96V44q0-20 20-20t20 20v52z" fill="#96919c" />
      <path d="M14 96V62q0-13 12-13t12 13v34z" fill="#2b1f18" />
      <path d="M26 92c-13-9-3-18-4-28 10 6 9 13 9 16 4-1 4-5 4-7 6 11 0 19-9 19z" fill="#f08a24" />
      <path d="M60 96v-8h8V78h-8q-9-1-12-9h52q-3 9-14 9h-4v10h10v8z" fill="#a9a5b0" />
      <path d="M58 66l42-10 6 3-5 4z" fill="#d9d7de" />
      <G x={90} y={42} r={28}>
        <path d="M-3-6h6v32h-6z" fill="#8a5c38" />
        <path d="M-13-18h26v13h-26z" fill="#7d7885" />
      </G>
      <path d="M70 52l-4-9M80 48v-9M62 60l-9-5" stroke="#fbd05c" strokeWidth="2.6" />
    </Scene>
  ),
  commodity_exchange: (
    <Scene sun={[98, 22]}>
      <Sea y={78} />
      <Ship x={34} y={92} s={0.86} sail="#c58be0" />
      <Ship x={88} y={104} s={0.86} sail="#fbd05c" />
      <path d="M42 30q18-12 36 0M78 30l-9-1M78 30l1-9" stroke="#0b7a6e" strokeWidth="3" />
      <path d="M78 44q-18 12-36 0M42 44l9 1M42 44l-1 9" stroke="#a63a12" strokeWidth="3" />
    </Scene>
  ),
  take_from_leader: (
    <Scene sky="#e9d3d6">
      <Hill d="M0 92q60-10 120 0v28H0z" fill="#d9c08a" />
      <Person x={32} y={108} coat="#a63a5a" s={1.35} />
      <path d="M20 50l2-13 6 6 4-9 4 9 6-6 2 13z" fill="#fbd05c" />
      <Person x={92} y={110} coat="#4a6b8a" s={1.3} />
      <path d="M80 66q12-10 24 0v-6q-12-9-24 0z" fill="#38271a" />
      <path d="M48 86q14-10 28 0" strokeWidth="3" />
      <path d="M50 84q-2-16 10-18 13 2 11 18-10 8-21 0z" fill="#b98a55" />
      <path d="M54 67h13M56 62h9" />
      <Coins x={60} y={112} s={0.9} />
    </Scene>
  ),
  take_resource_type: (
    <Scene sky="#f2dcb0">
      <Hill d="M0 96h120v24H0z" fill="#b98a55" />
      <path d="M10 46h100v50H10z" fill="#e6d6b0" />
      <path d="M4 46 18 24h84l14 22z" fill="#b14522" />
      <path d="M10 62h100M28 62v34M92 62v34" />
      {[40, 60, 80].map((x) => (
        <path key={x} d={`M${x - 9} 94c-4-13 3-17 4-21h10c1 4 8 8 4 21z`} fill="#e6cf98" />
      ))}
      <path d="M50 72c-4-13 3-17 4-21h12c1 4 8 8 4 21z" fill="#fbf1d6" />
      <path d="M36 73h8M56 73h8M76 73h8" />
      <Wheat x={18} y={98} s={0.7} />
      <Wheat x={104} y={98} s={0.7} />
    </Scene>
  ),
  take_commodity_type: (
    <Scene sky="#cfd9e3">
      <Hill d="M0 98h120v22H0z" fill="#d9c08a" />
      <path d="M18 100V40q0-24 42-24t42 24v60z" fill="#e6d6b0" />
      <path d="M30 100V46q0-16 30-16t30 16v54z" fill="#8a5c38" />
      <path d="M60 30v70M40 34v66M80 34v66" />
      <path d="M22 56l76 26M22 82l76-26" stroke="#a9a5b0" strokeWidth="6" />
      <path d="M22 56l76 26M22 82l76-26" strokeDasharray="7 5" />
      <path d="M47 62h26v23H47z" fill="#fbd05c" />
      <path d="M52 62v-7q0-8 8-8t8 8v7" strokeWidth="3.4" />
      <circle cx="60" cy="72" r="3" fill="#38271a" />
      <path d="M60 74v6" strokeWidth="2.6" />
    </Scene>
  ),
  remove_route: (
    <Scene>
      <Hill d="M0 62q60-18 120 0v58H0z" fill="#a9cf78" />
      <path d="M46 120 56 60h10l8 22M80 100l6 20" fill="none" />
      <path d="M46 120 55 62h11l5 18-10 8 14 9-6 9 10 14z" fill="#e9d29d" />
      <path d="M68 78l-9 9 14 8-6 10 9 12" stroke="#a63a12" strokeWidth="3" />
      <path d="M18 100V56M102 100V56" strokeWidth="4" stroke="#8a5c38" />
      <path d="M20 56h22l-5 7 5 7H20z" fill="#c8392b" />
      <path d="M100 56H78l5 7-5 7h22z" fill="#3f7f9a" />
      <Tree x={34} y={66} />
      <Tree x={90} y={52} s={0.8} />
    </Scene>
  ),
  force_displace: (
    <Scene sky="#4b4a6b">
      <circle cx="24" cy="24" r="11" fill="#fbf1d6" />
      <path d="M0 96h120v24H0z" fill="#353349" />
      <Guard x={86} y={106} s={1.05} tunic="#8a5a8f" />
      <path d="M10 112c0-38 9-54 27-54s27 16 27 54z" fill="#2b2430" />
      <path d="M22 66c2-24 28-24 30 0-3 13-27 13-30 0z" fill="#3b3344" />
      <path d="M29 63q3-3 6 0M41 63q3-3 6 0" stroke="#fbd05c" strokeWidth="2.6" />
      <path d="M58 84l14-6" strokeWidth="4" stroke="#2b2430" />
      <path d="M72 78l12-4" stroke="#d9d7de" strokeWidth="3.4" />
      <path d="M100 44l8-8M106 52l9-3" stroke="#fbf1d6" strokeWidth="2.4" />
    </Scene>
  ),
  robber_tax: (
    <Scene sky="#e4d9c4">
      <Hill d="M0 88h120v32H0z" fill="#8a5c38" />
      <Person x={60} y={92} coat="#4a4152" s={1.45} />
      <path d="M46 30h28l-3-14H49zM40 31h40" fill="#2b2430" />
      <path d="M48 47q6 5 12 0 6 5 12 0" />
      <path d="M8 92h104v10H8z" fill="#b98a55" />
      <path d="M16 74h32v18H16z" fill="#f6e3b4" />
      <path d="M21 80h20M21 86h14" />
      <Coins x={84} y={90} s={1.05} />
      <Coins x={103} y={90} s={0.7} />
      <path d="M58 88l8-18" strokeWidth="2.6" stroke="#fffaf0" />
    </Scene>
  ),
  defect_knight: (
    <Scene sky="#f3cfa9">
      <Hill d="M0 88q60-14 120 0v32H0z" fill="#a9cf78" />
      <path d="M16 104V34" strokeWidth="3" />
      <path d="M18 34h26l-6 8 6 8H18z" fill="#a6927a" />
      <path d="M104 104V34" strokeWidth="3" />
      <path d="M102 34H76l6 8-6 8h26z" fill={MINE} />
      <Guard x={60} y={110} s={1.2} tunic="#a6927a" crest />
      <path d="M60 78V110" stroke="none" />
      <path d="M78 92h20M98 92l-8-6M98 92l-8 6" stroke="#0b7a6e" strokeWidth="3.6" />
    </Scene>
  ),
  leaders_discard: (
    <Scene sky="#d8b9a0">
      <Hill d="M0 94h120v26H0z" fill="#96919c" />
      <path d="M66 94V46h44v48z" fill="#e6d6b0" />
      <path d="M60 46 88 26l28 20z" fill="#b14522" />
      <path d="M82 94V72h13v22M74 56h8v9h-8zM96 56h8v9h-8z" />
      <path d="M99 46c-9-9 1-14-1-23 9 5 8 11 7 14 4-1 4-5 4-7 6 9 0 16-10 16z" fill="#f08a24" />
      <Person x={20} y={114} coat="#6b8a4a" s={1.05} />
      <Person x={44} y={118} coat="#a63a12" s={1.05} />
      <path d="M32 96l6-34M55 100l8-36" stroke="#8a5c38" strokeWidth="3" />
      <path d="M35 62l-3-12M38 62l2-13M41 63l6-10" />
      <path d="M63 64c-5-5 0-8 0-13 6 4 5 11 0 13z" fill="#fbd05c" />
    </Scene>
  ),
  vp_science: (
    <Scene sky="#c9dbe8" sun={[60, 26]}>
      <path d="M0 98h120v22H0z" fill="#b98a55" />
      <path d="M60 92C46 80 28 80 12 86V48c16-6 34-5 48 6 14-11 32-12 48-6v38c-16-6-34-6-48 6z" fill="#fbf1d6" />
      <path d="M60 54v38M20 58q15-4 32 4M20 68q15-4 32 4M20 78q15-3 32 4M100 58q-15-4-32 4M100 68q-15-4-32 4M100 78q-15-3-32 4" />
      <path d="M12 86v8q24-6 48 6 24-12 48-6v-8" fill="#8fb7d8" />
    </Scene>
  ),
  vp_politics: (
    <Scene sky="#e9d3d6">
      <path d="M0 98h120v22H0z" fill="#a9cf78" />
      <path d="M24 22h72v76H24z" fill="#f6e3b4" />
      <path d="M18 22q6-9 12 0t-6 8M102 22q-6-9-12 0t6 8M18 98q6 9 12 0M102 98q-6 9-12 0" fill="#e9d29d" />
      <path d="M36 38h48M36 48h48M36 58h48M36 68h30" />
      <circle cx="78" cy="80" r="11" fill="#c8392b" />
      <path d="M72 80l4 5 8-9" stroke="#fff" strokeWidth="2.8" />
      <G x={44} y={86} r={-32}>
        <path d="M-3-24q8 8 2 22l-2 6-2-6q-5-14 2-22z" fill="#fffdf6" />
        <path d="M0-14V6" />
      </G>
    </Scene>
  ),
  // ---- what can be built ----
  road: (
    <Scene>
      <Hill d="M0 58q60-20 120 0v62H0z" fill="#a9cf78" />
      <path d="M30 120 52 54h16l22 66z" fill="#e9d29d" />
      <path d="M36 106h48M40 92h40M45 78h30M49 66h22M58 106v14M52 92v14M68 92v14M60 78v14M56 66v12" opacity=".6" />
      <path d="M24 120l22-66M96 120 74 54" stroke={MINE} strokeWidth="6" />
      <Tree x={16} y={86} s={1.2} />
      <Tree x={104} y={82} s={1.1} />
    </Scene>
  ),
  ship: (
    <Scene sun={[98, 24]}>
      <Cloud x={26} y={28} />
      <Sea y={86} />
      <Ship x={58} y={94} s={1.3} />
    </Scene>
  ),
  settlement: (
    <Scene>
      <Hill d="M0 74q60-22 120 0v46H0z" fill="#a9cf78" />
      <Tree x={18} y={84} s={1.3} />
      <House x={86} y={86} roof={MINE} />
      <House x={50} y={104} s={1.55} roof={MINE} />
      <path d="M84 112h26M86 106v10M96 106v10M106 106v10" />
    </Scene>
  ),
  city: (
    <Scene sky="#d9dfe0">
      <Hill d="M0 92q60-10 120 0v28H0z" fill="#a9cf78" />
      <Tower x={34} y={98} s={1.25} roof={MINE} />
      <Tower x={90} y={96} roof={MINE} />
      <House x={62} y={104} s={1.5} roof={MINE} />
      <House x={98} y={110} roof={MINE} />
      <path d="M34 21v-9l9 3-9 3" fill={MINE} />
    </Scene>
  ),
  rampart: (
    <Scene sky="#d9dfe0">
      <Tower x={60} y={84} s={1.1} roof={MINE} />
      <House x={34} y={86} roof={MINE} />
      <House x={88} y={86} roof={MINE} />
      <Hill d="M0 98h120v22H0z" fill="#a9cf78" />
      <Wall x={6} y={108} w={44} s={1.2} />
      <Wall x={62} y={108} w={44} s={1.2} />
      <path d="M52 108V84h16v24z" fill="#8a5c38" />
      <path d="M60 84v24M52 92h16" />
    </Scene>
  ),
  // ---- Wardens ----
  recruit: (
    <Scene>
      <Hill d="M0 90q60-14 120 0v30H0z" fill="#a9cf78" />
      <House x={98} y={92} />
      <Guard x={52} y={112} s={1.35} />
    </Scene>
  ),
  activate: (
    <Scene sky="#fbe3bd">
      <path d="M60 62 0 20V0h22zM60 62 42 0h36zM60 62 98 0h22v20z" fill="#fbd05c" stroke="none" opacity=".7" />
      <Hill d="M0 92q60-14 120 0v28H0z" fill="#a9cf78" />
      <Guard x={58} y={114} s={1.45} />
    </Scene>
  ),
  promote: (
    <Scene sky="#e3d6ea">
      <Hill d="M0 92q60-14 120 0v28H0z" fill="#a9cf78" />
      <Guard x={58} y={114} s={1.4} crest crown />
      <path d="M94 60l10-10 10 10M94 72l10-10 10 10" strokeWidth="4" stroke="#0b7a6e" />
    </Scene>
  ),
  // ---- improvements ----
  science: (
    <Scene sky="#c9dbe8">
      <path d="M0 92h120v28H0z" fill="#b98a55" />
      <path d="M8 0v74h28V0M8 24h28M8 50h28" fill="#b98a55" />
      <path
        d="M12 24V8h6v16zM20 24V11h5v13zM28 24V6h5v18zM11 50V34h7v16zM22 50V31h5v19zM12 74V58h5v16zM20 74V56h7v18z"
        fill="#c8392b"
      />
      <path d="M72 88c-8-7-20-7-28-4v24c8-3 20-3 28 4 8-7 20-7 28-4V84c-8-3-20-3-28 4z" fill={PAPER} />
      <path d="M72 88v24M50 90q8-2 16 2M50 97q8-2 16 2M78 92q8-4 16-2M78 99q8-4 16-2" />
      <path d="M88 74V50M80 74h16" strokeWidth="3" />
      <path d="M88 50c-8-8 0-12 0-20 6 6 8 14 0 20z" fill="#fbd05c" />
    </Scene>
  ),
  trade: (
    <Scene sky="#f2dcb0">
      <path d="M0 94h120v26H0z" fill="#b98a55" />
      <path d="M60 92V24M44 94h32M24 34h72" strokeWidth="3.5" />
      <circle cx="60" cy="22" r="5" fill="#fbd05c" />
      <path d="M24 34 10 66h28zM96 34 82 58h28z" />
      <path d="M8 66h32q-4 13-16 13T8 66zM80 58h32q-4 13-16 13T80 58z" fill="#e5a91f" />
      <path d="M16 66v-7h7v7zM24 66V55h8v11z" fill="#c58be0" />
      <Coins x={96} y={56} s={0.7} />
      <Coins x={26} y={112} />
      <Coins x={96} y={114} s={1.1} />
    </Scene>
  ),
  politics: (
    <Scene sky="#e9d3d6">
      <path d="M0 100h120v20H0z" fill="#a9cf78" />
      <path d="M12 42 60 14l48 28z" fill="#e6d6b0" />
      <path d="M16 42h88v8H16zM12 94h96v10H12z" fill={PAPER} />
      {[22, 42, 66, 86].map((x) => (
        <path key={x} d={`M${x} 50h12v44H${x}zM${x + 4} 54v36M${x + 8} 54v36`} fill={PAPER} />
      ))}
      <path d="M55 94V66h10v28z" fill="#8a5c38" />
      <circle cx="60" cy="32" r="6" fill="#c8392b" />
      <path d="M60 14V2l12 4-12 4" fill="#c8392b" />
    </Scene>
  ),
}
export type ArtName = keyof typeof ART
export const Art = ({ name }: { name: ArtName }) => (
  <svg
    className="art"
    viewBox="0 0 120 120"
    aria-hidden
    stroke={INK}
    strokeWidth="1.7"
    strokeLinejoin="round"
    strokeLinecap="round"
    fill="none"
  >
    <g filter="url(#ink)" transform="translate(-4 -4) scale(1.07)">
      {ART[name]}
    </g>
  </svg>
)
/** Makes straight lines a little uneven, as if drawn by hand. Rendered once per page. */
export const InkFilter = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden>
    <filter id="ink" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="1" seed="4" />
      <feDisplacementMap in="SourceGraphic" scale="4" />
    </filter>
  </svg>
)
