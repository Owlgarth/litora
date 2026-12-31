// Play prepared situations or whole games through the screen. Usage:
//   ./dev.sh proof play [group or situation ...]
//   ./dev.sh proof play --tablet [...]           with animations, and every place has to be confirmed
//   ./dev.sh proof play --3d [...]               on the 3D board
//   ./dev.sh proof play --whole [seed ...]        one game for each number, at the same time
import { launch, Robot } from './robot.mjs'
import { GOALS } from './goals.mjs'

const wanted = process.argv.slice(2)
const seeds = wanted.filter((word) => /^\d+$/.test(word)).map(Number)
const seed = seeds[0] ?? 1
const whole = wanted.includes('--whole')
const AT_ONCE = 6
const SOLID = wanted.includes('--3d')
const LOOK =
  (wanted.includes('--tablet') ? 'motion=normal&confirm=true' : 'motion=off&confirm=false') +
  `&board=${SOLID ? '3d' : 'flat'}`
const browser = await launch()

/** Do everything in the list, in this order. In between, answer whatever the screen asks. */
async function situation(name, goals) {
  const tablet = wanted.includes('--tablet')
  const robot = await Robot.open(browser, { seed, size: tablet ? '820x1180' : '1366x768', touch: tablet })
  await robot.go(`/test/${name}`, LOOK)
  await robot.checkTop()
  await robot.checkPlayers()
  let from = 0
  for (const goal of goals) {
    const until = Date.now() + 25_000
    const [how, what] = goal.split(':')
    const reached = () => robot.sent.slice(from).includes(how === 'auto' ? what : goal)
    while (!reached()) {
      if (Date.now() > until || robot.problems.length) {
        const saw = robot.sent.slice(from).join(', ') || 'nothing'
        robot.problems.unshift(`${goal} was not reached. The robot did: ${saw}`)
        await robot.page.screenshot({ path: `${process.env.PICTURES}/failed-${name}.png` })
        return robot.problems
      }
      await robot.ready().catch(() => undefined)
      if (await robot.answer()) continue
      if (how === 'tap' && (await robot.tap(what))) break
      if (!['decision', 'tap', 'auto'].includes(how) && (await robot.start(goal))) continue
      if (await robot.any('[data-action="roll_dice"]:enabled')) await robot.tapOne('[data-action="roll_dice"]:enabled')
      else await robot.page.waitForTimeout(100)
    }
    if (how === 'tap') continue
    if (how === 'auto') {
      const left = robot.all('[data-offer]')
      for (let i = 0; i < 30 && (await left.count()); i++) await robot.page.waitForTimeout(100)
      if (await left.count()) robot.problems.push(`after ${goal}, an offer is still on the screen`)
    }
    from = robot.sent.indexOf(how === 'auto' ? what : goal, from) + 1
  }
  await robot.ready().catch(() => robot.answer())
  await robot.page.waitForTimeout(200) // the answer of the server to the last command
  robot.checkPlaces(true)
  await robot.checkCardOrder()
  await robot.checkTop()
  if (!(await robot.any(`[data-board="${SOLID ? '3d' : 'flat'}"]`)))
    robot.problems.push('the wrong board is on the screen')
  if (!(await robot.any('[data-summary], [data-decision]'))) await robot.checkPlayers()
  await robot.page.context().close()
  return robot.problems
}

/** A whole game: build whatever is possible, trade now and then, answer everything, until somebody wins. */
async function game(seed) {
  const robot = await Robot.open(browser, { seed })
  const { page } = robot
  await robot.go('/', LOOK)
  await robot.tapOne('[data-action="create_game"]')
  await page.locator('[data-invite]').waitFor()
  await robot.tapOne('[data-fold="players"]')
  while (await robot.any('[data-controller="open"]')) {
    const open = await robot.all('[data-controller="open"]').count()
    await robot.tapOne('[data-action="add_bot"]')
    await page.waitForFunction((n) => document.querySelectorAll('[data-controller="open"]').length < n, open)
  }
  await page.locator('[data-action="start_game"]:enabled').click()
  await page.locator('.game').waitFor()
  const until = Date.now() + 420_000
  while (robot.view?.meta.phase !== 'GAME_OVER' && !robot.problems.length) {
    if (Date.now() > until) {
      robot.problems.push(`no winner in time, turn ${robot.view.meta.turn}`)
      break
    }
    await robot.ready().catch(() => undefined)
    await robot.checkTop()
    if (await robot.answer()) continue
    if (await robot.any('[data-action="roll_dice"]:enabled')) {
      await robot.tapOne('[data-action="roll_dice"]:enabled')
      continue
    }
    if (await robot.any('.offer-tray [data-action]:enabled')) {
      await robot.tapOne('.offer-tray [data-action]:enabled')
      continue
    }
    const offers = robot.offers()
    if (offers.length && robot.random() < 0.85) await robot.start(robot.one(offers))
    else if (robot.view.legal.bank_rates && robot.random() < 0.4)
      await robot.trade(robot.random() < 0.8 ? 'bank_trade' : 'propose_trade')
    else if (robot.view.legal.can_end_turn) await robot.start('end_turn')
    else if (robot.view.legal.discardable_progress_cards.length) await robot.start('discard_progress_card')
    else await page.waitForTimeout(80)
  }
  // The last dice or an attack can still be on the screen.
  for (let i = 0; i < 100 && !robot.problems.length && !(await robot.any('[data-summary]')); i++)
    if (!(await robot.answer())) await page.waitForTimeout(200)
  if (!(await robot.any('[data-summary]'))) robot.problems.push('the result is not shown')
  if (!(await robot.any(`[data-board="${SOLID ? '3d' : 'flat'}"]`)))
    robot.problems.push('the wrong board is on the screen')
  await page.screenshot({
    path: `${process.env.PICTURES}/${robot.problems.length ? 'failed-' : ''}whole-game-${seed}.png`,
  })
  const kinds = [...new Set(robot.sent)].sort()
  console.log(
    `whole game ${seed}: ${robot.view.meta.turn} turns, ${robot.sent.length} commands of ${kinds.length} kinds`,
  )
  if (wanted.includes('--kinds')) console.log(kinds.join('\n'))
  return robot.problems
}

const words = wanted.filter((word) => !word.startsWith('--') && !/^\d+$/.test(word))
const jobs = whole
  ? (seeds.length ? seeds : [1]).map((number) => [`whole game ${number}`, () => game(number)])
  : Object.entries(GOALS)
      .flatMap(([group, entries]) => Object.entries(entries).map(([name, goals]) => [group, name.split(' ')[0], goals]))
      .filter(([group, name]) => !words.length || words.includes(group) || words.includes(name))
      .map(([, name, goals]) => [`${name}: ${goals.join(', ')}`, () => situation(name, goals)])

let correct = 0
const total = jobs.length
const next = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const problems = await job[1]().catch((error) => [error.message.split('\n')[0]])
    if (!problems.length) correct++
    else console.log(`WRONG ${job[0]}\n  ${problems.join('\n  ')}`)
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, next))
await browser.close()
console.log(`play: ${correct} of ${total} correct`)
process.exit(correct === total && total ? 0 : 1)
