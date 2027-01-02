// Paints one landscape apart from the page, so that the page does not stand still meanwhile.
import { ART, type Ground } from '../basics'
import { FANTASY } from './fantasy'
import { LANDSCAPES, placeOn, type Extra } from './miniature'
import { Scene, W, type Light } from './scene'

/** `bare`: only the land, without the things that stand on it. */
export type Wish = { style: 'Miniature' | 'Fantasy'; ground: Exclude<Ground, 'desert'>; bare: boolean }

const canvas = (image?: ImageData) => {
  const made = new OffscreenCanvas(W, W)
  const c = made.getContext('2d')
  if (!c) throw new Error('This browser cannot draw pictures')
  if (image) c.putImageData(image, 0, 0)
  return { made, c }
}
const hexagon = (c: OffscreenCanvasRenderingContext2D, radius: number) => {
  c.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    c.lineTo(Math.cos(a) * radius, Math.sin(a) * radius)
  }
  c.closePath()
}

function lightOf({ style, ground, bare }: Wish): Light {
  if (style === 'Fantasy') return { sun: '#fff0cc', sky: '#b2c6ee', shade: 0.9 }
  if (ground === 'uncharted') return { sun: '#e8ecff', sky: '#a9bde6', shade: 0.4 }
  // The bare land is lit once more by the 3D board. The flat picture alone gets softer shadows.
  return { sun: '#ffe4b0', sky: '#a9bde6', shade: bare ? 1 : 0.75 }
}

/** How much of the colour and of the contrast a flat picture keeps. */
const SOFT = { Miniature: [0.82, 0.84], Fantasy: [0.88, 0.92] } as const
function soften(c: OffscreenCanvasRenderingContext2D, [colour, contrast]: readonly [number, number]) {
  const image = c.getImageData(0, 0, W, W)
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    const grey = (data[i] ?? 0) * 0.3 + (data[i + 1] ?? 0) * 0.59 + (data[i + 2] ?? 0) * 0.11
    for (let k = i; k < i + 3; k++) data[k] = 138 + (grey + ((data[k] ?? 0) - grey) * colour - 138) * contrast
  }
  c.putImageData(image, 0, 0)
}

/** The frame of dark wood of the Miniature style, with a pale inlay and mitred corners. */
function wooden(c: OffscreenCanvasRenderingContext2D) {
  const wood = c.createLinearGradient(-0.6, -0.8, 0.6, 0.8)
  for (const [at, tone] of [
    [0, '#c8925a'],
    [0.3, '#7a4e2a'],
    [0.55, '#a8743e'],
    [0.8, '#633f20'],
    [1, '#966634'],
  ] as const)
    wood.addColorStop(at, tone)
  for (const [radius, width, style] of [
    [ART - 0.026, 0.066, '#2a180a'],
    [ART - 0.026, 0.046, wood],
    [ART - 0.066, 0.012, '#f0dcb0'],
  ] as const) {
    hexagon(c, radius)
    c.lineWidth = width
    c.strokeStyle = style
    c.stroke()
  }
  c.lineWidth = 0.01
  c.strokeStyle = '#2a180a'
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    c.beginPath()
    c.moveTo(Math.cos(a) * (ART - 0.052), Math.sin(a) * (ART - 0.052))
    c.lineTo(Math.cos(a) * ART, Math.sin(a) * ART)
    c.stroke()
  }
}

/** The bronze frame of the Fantasy style, with a rivet at each corner. */
function frame(c: OffscreenCanvasRenderingContext2D) {
  const shade = c.createRadialGradient(0, 0, 0.35, 0, 0, ART)
  shade.addColorStop(0, '#0a061400')
  shade.addColorStop(1, '#1a0e2040')
  c.fillStyle = shade
  c.fillRect(-1, -1, 2, 2)
  const gold = c.createLinearGradient(-0.6, -0.8, 0.6, 0.8)
  for (const [at, tone] of [
    [0, '#f4dc92'],
    [0.3, '#8a6526'],
    [0.55, '#d9b35a'],
    [0.8, '#6e4e1c'],
    [1, '#c9a24a'],
  ] as const)
    gold.addColorStop(at, tone)
  for (const [radius, width, style] of [
    [ART - 0.024, 0.062, '#241608'],
    [ART - 0.026, 0.038, gold],
    [ART - 0.066, 0.012, '#241608'],
  ] as const) {
    hexagon(c, radius)
    c.lineWidth = width
    c.strokeStyle = style
    c.stroke()
  }
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    c.beginPath()
    c.arc(Math.cos(a) * (ART - 0.052), Math.sin(a) * (ART - 0.052), 0.024, 0, Math.PI * 2)
    c.fillStyle = gold
    c.fill()
    c.lineWidth = 0.01
    c.strokeStyle = '#241608'
    c.stroke()
  }
}

function paint(wish: Wish) {
  const { style, ground, bare } = wish
  const scene = new Scene(ground.length * 977 + ground.charCodeAt(0) * 31 + 17)
  const extra: Extra = style === 'Fantasy' ? FANTASY[ground](scene, bare) : LANDSCAPES[ground](scene, bare)
  const { picture, shine } = scene.render(lightOf(wish))
  const { made, c } = canvas()
  c.translate(W / 2, W / 2)
  c.scale(W / 2, W / 2)
  hexagon(c, ART)
  c.clip()
  c.lineCap = c.lineJoin = 'round'
  c.drawImage(canvas(picture).made, -1, -1, 2, 2)
  if (extra.bloom) {
    // A soft light around what glows: made small and then large again, which every browser can do.
    const small = new OffscreenCanvas(W / 12, W / 12)
    small.getContext('2d')?.drawImage(canvas(shine).made, 0, 0, small.width, small.height)
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = extra.bloom
    c.drawImage(small, -1, -1, 2, 2)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  extra.over?.(c, placeOn(scene))
  if (!bare) soften(c, SOFT[style])
  if (style === 'Fantasy') frame(c)
  else wooden(c)
  return made.transferToImageBitmap()
}

self.onmessage = ({ data }: MessageEvent<Wish>) => {
  const bitmap = paint(data)
  self.postMessage(bitmap, { transfer: [bitmap] })
}
