// Take a screenshot of a page, like a person who opens it. Usage: ./dev.sh look <path> [name] [width]x[height] [--signed-out]
// For example: ./dev.sh look /test/crowded_board crowded 1180x820
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const [path = '/', name = 'page', size = '1180x820'] = process.argv.slice(2).filter((word) => !word.startsWith('--'))
const [width, height] = size.split('x').map(Number)
const file = new URL(`../../tmp/look/${name}.png`, import.meta.url).pathname
mkdirSync(new URL('../../tmp/look/', import.meta.url), { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const context = await browser.newContext({ viewport: { width, height } })
const page = await context.newPage()
const signedOut = process.argv.includes('--signed-out')
const problems = []
page.on('console', (message) => {
  // Asking "who am I?" without being signed in gives a 401. That is right.
  if (message.type() === 'error' && !(signedOut && message.text().includes('401'))) problems.push(message.text())
})
page.on('pageerror', (error) => problems.push(error.message))
page.on('requestfailed', (request) => problems.push(`${request.url()} did not load`))

const site = `http://localhost:${process.env.UI_PORT}`
try {
  if (!signedOut) await context.request.post(`${site}/api/v1/session`, { data: { nickname: 'Ann' } })
  await page.goto(`${site}${path}`)
  await page.locator('[data-ready="true"]').waitFor({ state: 'attached', timeout: 10_000 })
} catch (error) {
  problems.push(error.message.split('\n')[0])
}
await page.screenshot({ path: file })
await browser.close()

console.log(`picture: ${file} (${width} x ${height})`)
console.log(problems.length ? `problems:\n${problems.join('\n')}` : 'problems: none')
process.exit(problems.length ? 1 : 0)
