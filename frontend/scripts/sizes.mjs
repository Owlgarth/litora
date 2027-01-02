// The sizes of the Tiles and of the pieces: they change the map at once and are kept, pieces keep their size on the
// screen when the Tiles grow, and the map shows by itself the places that can be chosen.
import { Robot } from './robot.mjs'

const NEAR = 0.05 // how far a factor may be off

export async function sizes(browser, look, screen) {
  const robot = await Robot.open(browser, { name: 'Sizes', ...screen })
  const { page, problems } = robot
  const solid = look.includes('board=3d')
  await robot.go('/test/many_cards', look)

  /** How large a Tile is on the screen, and a Village. A canvas has no elements: there, how far two harbors are apart. */
  const measure = () =>
    page.evaluate((solid) => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      if (!solid) {
        const village = box('[data-piece="settlement"] > g')
        return { tile: box('[data-terrain] image').width, village: village.width }
      }
      const [a, b] = [...document.querySelectorAll('[data-harbor-mark]')].map((mark) => mark.getBoundingClientRect())
      return { tile: Math.hypot(a.x - b.x, a.y - b.y), village: null }
    }, solid)
  const settled = () => page.waitForTimeout(700)
  const pressed = async (action) => (await page.getAttribute(`[data-action="${action}"]`, 'aria-pressed')) === 'true'
  const expect = (what, is, should) => {
    if (Math.abs(is / should - 1) > NEAR) problems.push(`${what}: ${is.toFixed(1)}, expected ${should.toFixed(1)}`)
  }
  const choose = async (action) => {
    await robot.tapOne(`[data-action="${action}"]`)
    await settled()
    return measure()
  }

  await robot.tapOne('[data-menu]')
  await settled()
  const small = await measure()
  const big = await choose('tile_XL')
  expect('a Tile with Tiles XL', big.tile, small.tile * 1.5)
  if (!solid) expect('a Village with Tiles XL', big.village, small.village)
  if (!solid) {
    expect('a Village with pieces M', (await choose('piece_M')).village, small.village * 0.8)
    expect('a Village with pieces XL', (await choose('piece_XL')).village, small.village * 1.15)
  } else await choose('piece_XL')

  // Without the words in the address, only what the device remembers is left.
  const address = page.url().split('?')[0]
  const reload = async () => {
    await page.goto(`${address}?${look}`)
    await robot.ready()
    await settled()
    await robot.tapOne('[data-menu]')
    await settled()
  }
  await reload()
  if (!(await pressed('tile_XL')) || !(await pressed('piece_XL'))) problems.push('the sizes are lost after a reload')
  expect('a Tile after a reload', (await measure()).tile, big.tile)

  // The whole map is on the screen again, also with large Tiles.
  await robot.tapOne('[data-action="recenter"]')
  await settled()
  const outside = await page.evaluate(() =>
    [...document.querySelectorAll('[data-terrain] image, [data-harbor-mark]')].filter((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect()
      return left < 0 || top < 0 || right > window.innerWidth || bottom > window.innerHeight
    }),
  )
  if (outside.length) problems.push('"Show the whole map" does not show the whole map')
  await robot.tapOne('[data-menu]')

  // A choice that cannot be seen: the map shows all places, clear of the panels, and goes back afterwards.
  await reload()
  await robot.tapOne('[data-menu]')
  await settled()
  /** Where the first Tile is, or in 3D the first harbor. */
  const where = () =>
    page.evaluate(() => {
      const { x, y } = document.querySelector('[data-terrain] image, [data-harbor-mark]').getBoundingClientRect()
      return { x, y }
    })
  const away = async () => {
    const [width, height] = [page.viewportSize().width / 2, page.viewportSize().height / 2]
    for (let i = 0; i < 2; i++) {
      await page.mouse.move(width, height)
      await page.mouse.down()
      await page.mouse.move(width - 400, height - 250, { steps: 8 })
      await page.mouse.up()
    }
    await settled()
  }
  const unreachable = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-target]')]
        .filter((target) => {
          const { x, y, width, height } = target.getBoundingClientRect()
          return !document.elementFromPoint(x + width / 2, y + height / 2)?.closest('[data-target]')
        })
        .map((target) => target.dataset.target),
    )
  await away()
  const dragged = await where()
  await robot.start('build_road')
  await page.locator('[data-target]').first().waitFor()
  await page.waitForTimeout(800)
  const hidden = await unreachable()
  if (hidden.length) problems.push(`places for a road that cannot be tapped: ${hidden.join(', ')}`)
  await robot.tapOne('.go [data-action="cancel"]')
  await page.waitForTimeout(2000)
  const back = await where()
  if (Math.hypot(back.x - dragged.x, back.y - dragged.y) > 3) problems.push('the map does not go back after a choice')

  // A place that the log names is shown.
  await robot.start('build_road')
  await page.locator('[data-target]').first().waitFor()
  await page.waitForTimeout(800)
  await robot.tapOne('[data-target]')
  if (await robot.any('.at-place [data-action="confirm"]')) await robot.tapOne('.at-place [data-action="confirm"]')
  await robot.ready()
  await page.waitForTimeout(2000)
  await away()
  await robot.tapOne('[data-log]')
  await settled()
  await page.locator('[data-window="log"] [data-place]').last().click()
  await page.waitForTimeout(800)
  const shown = await page.evaluate(() => {
    const ring = document.querySelector('.flat-fresh')?.getBoundingClientRect()
    // The part of the map that no panel covers.
    const free = document.querySelector('.free') ?? document.querySelector('.flat')
    const outer = free.getBoundingClientRect()
    const style = free.classList.contains('flat') ? getComputedStyle(free) : null
    const pad = (side) => (style ? parseFloat(style[`padding${side}`]) : 0)
    const [left, right] = [outer.left + pad('Left'), outer.right - pad('Right')]
    const [top, bottom] = [outer.top + pad('Top'), outer.bottom - pad('Bottom')]
    const [x, y] = ring ? [ring.x + ring.width / 2, ring.y + ring.height / 2] : [-1, -1]
    return x > left && x < right && y > top && y < bottom
  })
  if (!shown) problems.push('the place of a line in the log is not shown')
  await robot.tapOne('[data-window="log"] [data-close]')

  // What was saved before the sizes existed, or is not a size, gives the default.
  for (const [name, saved] of [
    ['old settings', {}],
    ['a wrong value', { tile: 'huge', piece: 7 }],
  ]) {
    await page.evaluate((saved) => {
      const state = { language: 'en', board: 'flat', style: 'Miniature', ...saved }
      localStorage.setItem('litora.settings', JSON.stringify({ state, version: 1 }))
    }, saved)
    await reload()
    if (!(await pressed('tile_M')) || !(await pressed('piece_L'))) problems.push(`with ${name}, the sizes are wrong`)
    await robot.tapOne('[data-menu]')
  }
  await page.context().close()
  return problems
}
