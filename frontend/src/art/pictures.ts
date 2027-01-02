// Tile pictures painted in code: "Miniature" (a model in the sun) and "Fantasy" (a world at dusk), both in ./painter,
// "Drawn" (ink and watercolour), "Football" (shirts), and "Blocks" (pixels) for the flat board.
import { useSyncExternalStore } from 'react'
import { ART, random, type Ground } from './basics'
import { football } from './football'
import { mix, rgb } from './painter/colors'
import type { Wish } from './painter/worker'

export { ART, random, type Ground }
export type Style = 'Miniature' | 'Drawn' | 'Blocks' | 'Fantasy' | 'Football'
export const STYLES: Style[] = ['Miniature', 'Drawn', 'Blocks', 'Fantasy', 'Football']

/** What surrounds the pictures of a style, the same on both boards. */
export type Look = Record<'far' | 'middle' | 'deep' | 'shallow' | 'shore', string> & // the sea, from far to the beach
  Record<'sand' | 'line' | 'rim' | 'border' | 'lane' | 'foam', string> & {
    /** The Number markers, where they differ from the usual ones. */
    token?: Record<'face' | 'ring' | 'plain' | 'hot', string>
    /** The sea is a football pitch. */
    pitch?: boolean
  }
const EVENING: Look = {
  ...{ far: '#112e3a', middle: '#265d6e', deep: '#1d4a5a', shallow: '#2b6473', shore: '#4a8a92' },
  ...{ sand: '#d6c397', line: '#a8946a', rim: '#b7a275', border: '#241b12', lane: '#a9d0d6', foam: '#fcf8ec' },
}
const AFTERNOON: Look = {
  ...EVENING,
  ...{ far: '#133f58', middle: '#3187a0', deep: '#1f627f', shallow: '#3a97a8', shore: '#6cc0bd' },
  ...{ sand: '#e3cb94', line: '#b99c66', rim: '#c4a873' },
}
const PITCH: Look = {
  ...{ far: '#1d5c28', middle: '#2f8a3c', deep: '#2a7d36', shallow: '#2f8a3c', shore: '#37964a' },
  ...{ sand: '#eef2e6', line: '#9aa896', rim: '#cfd8c6', border: '#1d3a22', lane: '#ffffff', foam: '#eef2e6' },
  token: { face: '#ffffff', ring: '#16161a', plain: '#16161a', hot: '#c8261f' },
  pitch: true,
}
// A clear day over old stones, with bronze.
const HEROIC: Look = {
  ...{ far: '#174260', middle: '#3a88a4', deep: '#256682', shallow: '#459fae', shore: '#7fcac2' },
  ...{ sand: '#cfc4ac', line: '#8f7a50', rim: '#998a70', border: '#43300f', lane: '#dcebdc', foam: '#f6fcf8' },
  token: { face: '#f4e7c4', ring: '#8a6526', plain: '#2a1a0e', hot: '#a8200f' },
}
export const LOOKS: Record<Style, Look> = {
  Miniature: AFTERNOON,
  Drawn: EVENING,
  Blocks: EVENING,
  Fantasy: HEROIC,
  Football: PITCH,
}

const SIZE = 576
const INK = '#38271a'
type Ctx = CanvasRenderingContext2D

/** A canvas where one unit is the radius of a whole tile and (0, 0) is its middle. Everything is cut to the landscape. */
function paper(paint: (c: Ctx) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw pictures')
  c.translate(SIZE / 2, SIZE / 2)
  c.scale(SIZE / 2, SIZE / 2)
  c.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    c.lineTo(Math.cos(a) * ART, Math.sin(a) * ART)
  }
  c.closePath()
  c.clip()
  c.lineCap = c.lineJoin = 'round'
  paint(c)
  return canvas
}

// ---- Drawn ----
const WASH: Record<Ground, [string, string, string]> = {
  forest: ['#3f6f42', '#2f5a36', '#548350'],
  pasture: ['#add66a', '#93c14e', '#c6e58e'],
  fields: ['#f3b62a', '#e09a14', '#fbd05c'],
  hills: ['#cd5a33', '#b14522', '#e07a50'],
  mountains: ['#96919c', '#7d7885', '#b1adb6'],
  desert: ['#f3e4bd', '#e6cf98', '#fbf1d6'],
  gold: ['#8a5a22', '#704414', '#a87635'],
  uncharted: ['#655668', '#524557', '#78687b'],
}
type XY = [number, number]
type XYS = [number, number, number]
const line = (c: Ctx, points: XY[], width = 0.02, color = INK) => {
  c.beginPath()
  points.forEach(([x, y]) => c.lineTo(x, y))
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}
const shape = (c: Ctx, fill: string, path: () => void, width = 0.022) => {
  c.beginPath()
  path()
  c.fillStyle = fill
  c.fill()
  c.lineWidth = width
  c.strokeStyle = INK
  c.stroke()
}
const inkTree = (c: Ctx, x: number, y: number, s: number, fill: string) => {
  shape(c, '#8a5c38', () => c.rect(x - 0.02 * s, y, 0.04 * s, 0.12 * s))
  shape(c, fill, () => {
    c.arc(x - 0.08 * s, y - 0.03 * s, 0.075 * s, 0.6 * Math.PI, 1.5 * Math.PI)
    c.arc(x, y - 0.13 * s, 0.09 * s, 1.1 * Math.PI, 1.95 * Math.PI)
    c.arc(x + 0.08 * s, y - 0.03 * s, 0.075 * s, 1.5 * Math.PI, 0.4 * Math.PI)
    c.closePath()
  })
  for (const d of [0.02, 0.06])
    line(
      c,
      [
        [x + d * s, y - 0.01 * s],
        [x + (d + 0.05) * s, y - 0.07 * s],
      ],
      0.012,
    )
}
const inkSheep = (c: Ctx, x: number, y: number, s: number) => {
  for (const d of [-0.06, 0.05])
    line(
      c,
      [
        [x + d * s, y + 0.05 * s],
        [x + d * s, y + 0.13 * s],
      ],
      0.025,
    )
  shape(c, '#fffaf0', () => {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      c.arc(x + Math.cos(a) * 0.085 * s, y + Math.sin(a) * 0.05 * s, 0.045 * s, a - 1.1, a + 1.1)
    }
    c.closePath()
  })
  shape(c, INK, () => c.ellipse(x + 0.14 * s, y - 0.03 * s, 0.04 * s, 0.05 * s, 0.3, 0, 7))
}
const inkPeak = (c: Ctx, x: number, y: number, s: number) => {
  shape(c, '#dcd8df', () => {
    c.moveTo(x - 0.26 * s, y)
    c.lineTo(x - 0.1 * s, y - 0.24 * s)
    c.lineTo(x, y - 0.42 * s)
    c.lineTo(x + 0.12 * s, y - 0.2 * s)
    c.lineTo(x + 0.27 * s, y)
  })
  shape(
    c,
    '#fffdf8',
    () => {
      c.moveTo(x - 0.08 * s, y - 0.28 * s)
      c.lineTo(x, y - 0.42 * s)
      c.lineTo(x + 0.08 * s, y - 0.28 * s)
      c.lineTo(x + 0.02 * s, y - 0.24 * s)
      c.lineTo(x - 0.02 * s, y - 0.29 * s)
      c.closePath()
    },
    0.016,
  )
  for (let i = 0; i < 5; i++)
    line(
      c,
      [
        [x + (0.05 + i * 0.04) * s, y - (0.21 - i * 0.04) * s],
        [x + (0.02 + i * 0.045) * s, y - 0.02 * s],
      ],
      0.013,
    )
}
const DRAWN: Record<Exclude<Ground, 'desert'>, (c: Ctx) => void> = {
  forest: (c) => {
    const spots: XY[] = [
      [-0.18, -0.52],
      [0.18, -0.54],
      [0, -0.42],
      [-0.42, -0.34],
      [0.42, -0.34],
      [-0.24, -0.28],
      [0.24, -0.28],
      [-0.52, -0.06],
      [0.52, -0.06],
      [-0.5, 0.22],
      [0.5, 0.22],
      [-0.3, 0.5],
      [0.3, 0.5],
    ]
    spots.forEach(([x, y], i) => inkTree(c, x, y, 1.15, ['#7fb35a', '#94c46c', '#6ba34f'][i % 3] ?? ''))
  },
  pasture: (c) => {
    for (const [x, y] of [
      [-0.1, -0.62],
      [-0.56, 0.02],
      [0.55, 0.05],
      [-0.4, 0.42],
      [0.42, 0.4],
      [0.05, 0.62],
      [0.12, -0.3],
    ] as XY[])
      for (const d of [-0.03, 0, 0.03])
        line(
          c,
          [
            [x + d, y],
            [x + d * 2, y - 0.07],
          ],
          0.014,
          '#54752f',
        )
    inkSheep(c, -0.32, -0.3, 1.6)
    inkSheep(c, 0.24, -0.42, 1.5)
    inkSheep(c, 0.47, -0.06, 1.15)
    inkSheep(c, -0.42, 0.42, 1.15)
  },
  fields: (c) => {
    for (let i = -9; i <= 9; i++) {
      c.beginPath()
      c.moveTo(i * 0.1 - 0.1, -0.9)
      c.quadraticCurveTo(i * 0.1 + 0.12, 0, i * 0.1 - 0.1, 0.9)
      c.lineWidth = 0.014
      c.strokeStyle = '#a8771f'
      c.stroke()
    }
    for (const [x, y, s] of [
      [-0.34, -0.26, 1.1],
      [0, -0.4, 1.2],
      [0.34, -0.26, 1.1],
      [-0.42, 0.34, 0.8],
      [0.42, 0.34, 0.8],
    ] as XYS[]) {
      shape(c, '#ffe68f', () => {
        c.moveTo(x - 0.05 * s, y)
        c.quadraticCurveTo(x - 0.03 * s, y - 0.08 * s, x - 0.13 * s, y - 0.2 * s)
        c.quadraticCurveTo(x, y - 0.27 * s, x + 0.13 * s, y - 0.2 * s)
        c.quadraticCurveTo(x + 0.03 * s, y - 0.08 * s, x + 0.05 * s, y)
        c.quadraticCurveTo(x + 0.03 * s, y + 0.04 * s, x + 0.1 * s, y + 0.1 * s)
        c.lineTo(x - 0.1 * s, y + 0.1 * s)
        c.quadraticCurveTo(x - 0.03 * s, y + 0.04 * s, x - 0.05 * s, y)
      })
      for (const d of [-0.06, 0, 0.06])
        line(
          c,
          [
            [x + d * 0.4 * s, y - 0.04 * s],
            [x + d * s, y - 0.18 * s],
          ],
          0.012,
        )
      line(
        c,
        [
          [x - 0.05 * s, y],
          [x + 0.05 * s, y],
        ],
        0.035,
        '#9c3d22',
      )
    }
  },
  hills: (c) => {
    for (const [x, y, s, f] of [
      [-0.3, -0.24, 1, '#e8936a'],
      [0.32, -0.22, 1.05, '#f0a57e'],
      [0, -0.3, 1.25, '#de8156'],
    ] as const) {
      shape(c, f, () => {
        c.moveTo(x - 0.28 * s, y)
        c.quadraticCurveTo(x - 0.16 * s, y - 0.28 * s, x, y - 0.27 * s)
        c.quadraticCurveTo(x + 0.18 * s, y - 0.26 * s, x + 0.28 * s, y)
      })
      for (const d of [0.07, 0.14])
        line(
          c,
          [
            [x - (0.24 - d * 0.5) * s, y - d * s],
            [x, y - (d + 0.03) * s],
            [x + (0.22 - d * 0.5) * s, y - d * s],
          ],
          0.014,
        )
    }
    for (const [x, y] of [
      [-0.47, 0.3],
      [0.47, 0.3],
    ] as XY[])
      for (const [dx, dy] of [
        [-0.07, 0],
        [0.07, 0],
        [0, -0.075],
      ] as XY[])
        shape(c, '#ffc39f', () => c.rect(x + dx - 0.065, y + dy, 0.13, 0.07), 0.016)
  },
  mountains: (c) => {
    inkPeak(c, -0.33, -0.12, 0.95)
    inkPeak(c, 0.34, -0.12, 0.95)
    inkPeak(c, 0, -0.16, 1.2)
    for (const [x, y] of [
      [-0.48, 0.3],
      [0.46, 0.32],
      [-0.2, 0.58],
      [0.2, 0.6],
    ] as XY[])
      shape(
        c,
        '#a7a3ae',
        () => {
          c.moveTo(x - 0.07, y)
          c.lineTo(x - 0.02, y - 0.07)
          c.lineTo(x + 0.06, y - 0.03)
          c.lineTo(x + 0.08, y)
          c.closePath()
        },
        0.016,
      )
  },
  gold: (c) => {
    for (const [x, y, s] of [
      [-0.32, -0.18, 1],
      [0.34, -0.18, 1],
      [0, -0.26, 1.25],
    ] as XYS[]) {
      shape(c, '#b98a55', () => {
        c.moveTo(x - 0.24 * s, y)
        c.lineTo(x - 0.17 * s, y - 0.17 * s)
        c.lineTo(x - 0.02 * s, y - 0.25 * s)
        c.lineTo(x + 0.15 * s, y - 0.19 * s)
        c.lineTo(x + 0.24 * s, y)
        c.closePath()
      })
      for (const [dx, dy] of [
        [-0.1, -0.1],
        [0.04, -0.16],
        [0.1, -0.06],
      ] as XY[])
        shape(
          c,
          '#ffd62e',
          () => {
            c.moveTo(x + (dx - 0.05) * s, y + dy * s)
            c.lineTo(x + dx * s, y + (dy - 0.05) * s)
            c.lineTo(x + (dx + 0.05) * s, y + dy * s)
            c.lineTo(x + dx * s, y + (dy + 0.04) * s)
            c.closePath()
          },
          0.015,
        )
    }
    for (const [x, y] of [
      [-0.48, 0.28],
      [0.48, 0.28],
      [0, 0.6],
    ] as XY[])
      shape(c, '#ffd62e', () => c.ellipse(x, y, 0.06, 0.045, 0.3, 0, 7), 0.016)
  },
  uncharted: (c) => {
    for (const [x, y, r] of [
      [-0.35, -0.3, 0.16],
      [0.3, -0.38, 0.14],
      [0.42, 0.16, 0.16],
      [-0.38, 0.3, 0.15],
      [0.08, 0.52, 0.13],
      [0, 0, 0.2],
    ] as XYS[]) {
      c.beginPath()
      for (let i = 0; i < 40; i++)
        c.lineTo(x + Math.cos(i / 3.2) * r * (1 - i / 44), y + Math.sin(i / 3.2) * r * 0.7 * (1 - i / 44))
      c.lineWidth = 0.02
      c.strokeStyle = '#d9cede'
      c.stroke()
    }
  },
}
/** The Wasteland has one colour and nothing on it. */
const plain = (color: string) =>
  paper((c) => {
    c.fillStyle = color
    c.fillRect(-1, -1, 2, 2)
  })
function drawn(ground: Ground) {
  if (ground === 'desert') return plain(WASH.desert[0])
  return paper((c) => {
    const r = random(ground.length * 977 + 5),
      [base, dark, light] = WASH[ground]
    c.fillStyle = base
    c.fillRect(-1, -1, 2, 2)
    for (let i = 0; i < 70; i++) {
      c.globalAlpha = 0.1 + r() * 0.12
      c.fillStyle = i % 2 ? dark : light
      c.beginPath()
      c.ellipse(r() * 1.8 - 0.9, r() * 1.8 - 0.9, 0.08 + r() * 0.24, 0.05 + r() * 0.16, r() * 3, 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
    DRAWN[ground](c)
  })
}

// ---- Blocks (pixels) ----
// The colours lie far apart and each landscape has a dark edge, so that areas of the map can be told apart.
export const TONES: Record<Ground, string[]> = {
  forest: ['#27582c', '#2e6332', '#214d26'],
  pasture: ['#a6dc52', '#b2e660', '#99d147'],
  fields: ['#edb41f', '#fac634', '#dea616'],
  hills: ['#bd4a25', '#ca5730', '#ac3f1d'],
  mountains: ['#7d88a4', '#8a95b1', '#707b96'],
  desert: ['#f3e3b4', '#f9ecc6', '#ebd8a2'],
  gold: ['#6b4a7c', '#775689', '#5d3f6d'],
  uncharted: ['#4d535c', '#575e68', '#43484f'],
}
export const EDGES: Record<Ground, string> = {
  forest: '#102a14',
  pasture: '#5b9422',
  fields: '#9a6a06',
  hills: '#6c200c',
  mountains: '#3b4561',
  desert: '#b99a5c',
  gold: '#30203c',
  uncharted: '#22252a',
}
/** The lighter of the two stones that a border of the Blocks style is laid with. */
export const STONE = (ground: Ground) => `#${hex(mix(rgb(EDGES[ground]), rgb('#f2e2c0'), 0.42))}`
const hex = (color: number[]) => color.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const PIXEL: Record<string, string> = {
  g: '#6fb04a',
  G: '#8fcb62',
  t: '#5a3a20',
  w: '#fffaf0',
  k: '#33261d',
  y: '#ffe27a',
  o: '#b9770f',
  s: '#8a5a10',
  b: '#f2a075',
  m: '#7a2a10',
  p: '#6b6673',
  d: '#4d4855',
  c: '#5f8a3a',
}
const SPRITE: Partial<Record<Ground, [string[], XY[]]>> = {
  forest: [
    [
      '....g....',
      '...gGg...',
      '..ggggg..',
      '...gGg...',
      '..ggggg..',
      '.gGggggg.',
      '..ggGgg..',
      '.ggggggg.',
      'ggGgggGgg',
      '....t....',
      '....t....',
    ],
    [
      [-0.36, -0.22],
      [0.36, -0.22],
      [0, -0.34],
      [-0.48, 0.24],
      [0.48, 0.24],
    ],
  ],
  pasture: [
    ['..wwwww...', '.wwwwwwkk.', 'wwwwwwwkk.', 'wwwwwwwk..', '.wwwwww...', '.k...k....', '.k...k....'],
    [
      [-0.3, -0.32],
      [0.26, -0.42],
      [0.46, -0.04],
      [-0.42, 0.38],
    ],
  ],
  fields: [
    ['..y..', 'y.y.y', 'yyyyy', '.yyy.', 'y.y.y', 'yyyyy', '.yyy.', '..s..', '..s..'],
    [
      [-0.44, -0.22],
      [-0.22, -0.34],
      [0, -0.4],
      [0.22, -0.34],
      [0.44, -0.22],
      [-0.46, 0.28],
      [0.46, 0.28],
    ],
  ],
  hills: [
    ['...mmmmm...', '...mbbbm...', '...mbbbm...', 'mmmmmmmmmmm', 'mbbbbmbbbbm', 'mbbbbmbbbbm', 'mmmmmmmmmmm'],
    [
      [-0.3, -0.24],
      [0.3, -0.24],
      [0, -0.46],
    ],
  ],
  mountains: [
    [
      '......w......',
      '.....www.....',
      '....wwwwd....',
      '....pwpdd....',
      '...ppppddd...',
      '..pppppdddd..',
      '.ppppppddddd.',
      'pppppppdddddd',
    ],
    [
      [-0.34, -0.2],
      [0.34, -0.2],
      [0, -0.36],
    ],
  ],
  desert: [
    ['...c...', 'c..c...', 'c..c..c', 'cccc..c', '...cccc', '...c...', '...c...'],
    [
      [-0.3, -0.3],
      [0.3, -0.36],
    ],
  ],
  gold: [
    ['.yyy..', 'yyyyy.', 'yyyyyo', '.oooo.'],
    [
      [-0.36, -0.2],
      [0, -0.44],
      [0.36, -0.2],
      [-0.42, 0.28],
      [0.42, 0.28],
    ],
  ],
}
function pixels(ground: Ground) {
  return paper((c) => {
    // A wall of stones around the Tile, with a larger one in every corner.
    const edge = () => {
      const block = (x: number, y: number, w: number, h: number, color: string) => {
        c.fillStyle = EDGES[ground]
        c.fillRect(x - w / 2 - 0.012, y - h / 2 - 0.012, w + 0.024, h + 0.024)
        c.fillStyle = color
        c.fillRect(x - w / 2, y - h / 2, w, h)
        c.fillStyle = '#ffffff40'
        c.fillRect(x - w / 2, y - h / 2, w, h * 0.22)
      }
      for (let i = 0; i < 6; i++) {
        c.save()
        c.rotate(((i + 1) * Math.PI) / 3)
        for (let k = 0; k < 7; k++)
          block(ART * 0.866 - 0.032, (k - 3) * 0.1, 0.064, 0.086, k % 2 ? EDGES[ground] : STONE(ground))
        c.restore()
      }
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3
        block(Math.cos(a) * (ART - 0.05), Math.sin(a) * (ART - 0.05), 0.09, 0.09, STONE(ground))
      }
    }
    const r = random(ground.length * 311 + 7),
      p = 1 / 24
    for (let i = -24; i < 24; i += 2)
      for (let j = -24; j < 24; j += 2) {
        c.fillStyle = TONES[ground][Math.floor(r() * 3)] ?? ''
        c.fillRect(i * p, j * p, p * 2.05, p * 2.05)
      }
    const sprite = SPRITE[ground]
    if (!sprite) return edge()
    const [rows, spots] = sprite
    for (const [x, y] of spots) {
      const left = Math.round(x / p - (rows[0] ?? '').length / 2),
        top = Math.round(y / p - rows.length / 2)
      rows.forEach((row, j) =>
        [...row].forEach((ch, i) => {
          if (ch !== '.') {
            c.fillStyle = PIXEL[ch] ?? ''
            c.fillRect((left + i) * p, (top + j) * p, p * 1.03, p * 1.03)
          }
        }),
      )
    }
    edge()
  })
}

// ---- Miniature and Fantasy ----
/** The colour of a Tile until its picture is there. The Wasteland keeps it. */
const UNPAINTED: Record<Wish['style'], Record<Ground, string>> = {
  Miniature: {
    ...{ forest: '#2f6035', pasture: '#93b94a', fields: '#d9a838', hills: '#bc6434' },
    ...{ mountains: '#80838c', desert: '#e6bd72', gold: '#6e5138', uncharted: '#5d687e' },
  },
  Fantasy: {
    ...{ forest: '#4d8040', pasture: '#93b548', fields: '#e0b23c', hills: '#c4703f' },
    ...{ mountains: '#8a8c9c', desert: '#c2a87c', gold: '#8a705a', uncharted: '#4c4480' },
  },
}
const painted = new Set<() => void>()
/** Calls `then` every time that a picture has been finished. */
export function whenPainted(then: () => void) {
  painted.add(then)
  return () => {
    painted.delete(then)
  }
}
/** The plain colour at once, and the model as soon as it is painted. */
function later(style: Wish['style'], ground: Ground, bare: boolean) {
  const canvas = plain(UNPAINTED[style][ground])
  if (ground === 'desert' || typeof OffscreenCanvas === 'undefined') return canvas
  const worker = new Worker(new URL('./painter/worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<ImageBitmap>) => {
    // The canvas is still cut to the landscape.
    canvas.getContext('2d')?.drawImage(data, -1, -1, 2, 2)
    data.close()
    worker.terminate()
    urls.delete(keyOf(style, ground, bare))
    painted.forEach((then) => then())
  }
  worker.postMessage({ style, ground, bare } satisfies Wish)
  return canvas
}

const PAINT: Record<Style, (ground: Ground, bare: boolean) => HTMLCanvasElement> = {
  Miniature: (ground, bare) => later('Miniature', ground, bare),
  Drawn: drawn,
  Blocks: pixels,
  Fantasy: (ground, bare) => later('Fantasy', ground, bare),
  Football: (ground) => paper((c) => football(c, ground)),
}
const keyOf = (style: Style, ground: Ground, bare: boolean) => `${style}:${ground}${bare ? ':bare' : ''}`
const canvases = new Map<string, HTMLCanvasElement>()
/** The picture of a landscape, each one painted only once. `bare`: without what the 3D board builds as models. */
export function picture(style: Style, ground: Ground, bare = false): HTMLCanvasElement {
  const only = bare && (style === 'Miniature' || style === 'Fantasy')
  const key = keyOf(style, ground, only)
  const canvas = canvases.get(key) ?? PAINT[style](ground, only)
  canvases.set(key, canvas)
  return canvas
}

const urls = new Map<string, string>()
/** The same as an address for `<image>`. */
function pictureUrl(style: Style, ground: Ground): string {
  const key = `${style}:${ground}`
  const url = urls.get(key) ?? picture(style, ground).toDataURL()
  urls.set(key, url)
  return url
}
/** The address of a picture, and the new one when the picture has been finished. */
export const usePictureUrl = (style: Style, ground: Ground) =>
  useSyncExternalStore(whenPainted, () => pictureUrl(style, ground))
