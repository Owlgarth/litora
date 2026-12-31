// Somebody who plays the tutorial without reading: they tap only what the golden frame surrounds, and "Next".
// Usage: ./dev.sh proof play tutorial [width]x[height] [query] [--pictures]
import { mkdirSync } from 'node:fs'
import { BASE, launch } from './robot.mjs'

const [size = '1600x900', query = 'motion=off'] = process.argv
  .slice(2)
  .filter((word) => !word.startsWith('--') && word !== 'tutorial')
const pictures = process.argv.includes('--pictures')
const [width, height] = size.split('x').map(Number)
const folder = new URL(`../../tmp/look/tutorial-${size}/`, import.meta.url).pathname
if (pictures) mkdirSync(folder, { recursive: true })

const MOST_TAPS = 14 // for one lesson. The trade table needs the most
const problems = []
const browser = await launch()
const context = await browser.newContext({ viewport: { width, height } })
context.setDefaultTimeout(15_000)
const page = await context.newPage()
page.on('console', (message) => message.type() === 'error' && problems.push(message.text()))
page.on('pageerror', (error) => problems.push(error.message))

const lessonNow = () => page.locator('[data-lesson]').getAttribute('data-lesson')
const seen = []

/** The middle of the frame. It needs a moment until it stands still. */
async function target() {
  await page.waitForTimeout(420)
  const box = await page.locator('.guide-frame').boundingBox()
  return box && { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function follow(name) {
  for (let taps = 0; taps < MOST_TAPS; taps++) {
    if ((await lessonNow()) !== name) return
    const at = await target()
    if (!at) continue
    await page.mouse.click(at.x, at.y)
    await page.mouse.move(5, height - 5)
    await page.waitForTimeout(150)
  }
  throw new Error(`the frame does not lead out of the lesson "${name}"`)
}

try {
  await context.request.post(`${BASE}/api/v1/session`, { data: { nickname: 'Newcomer' } })
  const game = await (await context.request.post(`${BASE}/api/v1/tutorial/games`)).json()
  await page.goto(`${BASE}/game/${game.id}?${query}`)
  const lessons = await (await context.request.get(`${BASE}/api/v1/tutorial/lessons`)).json()
  for (const [i, { name, command }] of lessons.entries()) {
    // The attack lies over everything until it has been read.
    while ((await lessonNow().catch(() => null)) !== name || (await page.locator('.veil').count())) {
      const close = page.locator('[data-action="close_moment"]')
      if (await close.count()) await close.click().catch(() => null)
      if (name === 'victory' && (await lessonNow()) === name) break
      await page.waitForTimeout(100)
    }
    seen.push(name)
    if (pictures) {
      await target()
      await page.screenshot({ path: `${folder}${String(i + 1).padStart(2, '0')}-${name}.png` })
    }
    if (command) await follow(name)
    else if (name !== 'victory') await page.locator('[data-action="lesson_next"]').click()
  }
  if ((await page.locator('.game').getAttribute('data-phase')) !== 'GAME_OVER') problems.push('the game is not over')
} catch (error) {
  problems.push(`after ${seen.at(-1)}: ${error.message}`)
  await page.screenshot({ path: new URL('../../tmp/look/tutorial-problem.png', import.meta.url).pathname })
}
await browser.close()
console.log(`tutorial ${size}: ${seen.length} lessons`)
console.log(problems.length ? `problems:\n${problems.join('\n')}` : 'problems: none')
process.exit(problems.length ? 1 : 0)
