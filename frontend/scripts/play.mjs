// Play prepared situations or whole games through the screen. Usage:
//   ./dev.sh proof play [group or situation ...]         two_people: two people at one table write to each other
//                                                played_card: the card that everybody sees, at several screens
//                                                log_card: the card that a click on its name in the log shows
//   ./dev.sh proof play --tablet [...]           with animations, and every place has to be confirmed
//   ./dev.sh proof play --3d [...]               on the 3D board
//   ./dev.sh proof play --sizes=XL,M [...]       with this size of the Tiles and of the pieces
//                                                sizes: what the settings for them do
//   ./dev.sh proof play --whole [seed ...]        one game for each number, at the same time
import { BASE, launch, Robot } from './robot.mjs'
import { GOALS } from './goals.mjs'
import { logCards, playedCards, watchCards } from './played.mjs'
import { sizes } from './sizes.mjs'

const wanted = process.argv.slice(2)
const seeds = wanted.filter((word) => /^\d+$/.test(word)).map(Number)
const seed = seeds[0] ?? 1
const whole = wanted.includes('--whole')
const AT_ONCE = 6
const SOLID = wanted.includes('--3d')
const [TILE, PIECE] =
  wanted
    .find((word) => word.startsWith('--sizes='))
    ?.slice(8)
    .split(',') ?? []
const LOOK =
  (wanted.includes('--tablet') ? 'motion=normal&confirm=true' : 'motion=off&confirm=false') +
  `&board=${SOLID ? '3d' : 'flat'}` +
  (TILE ? `&tile=${TILE}&piece=${PIECE}` : '')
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
  const cards = await watchCards(robot)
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
  const played = await cards()
  if (!(await robot.any(`[data-board="${SOLID ? '3d' : 'flat'}"]`)))
    robot.problems.push('the wrong board is on the screen')
  await page.screenshot({
    path: `${process.env.PICTURES}/${robot.problems.length ? 'failed-' : ''}whole-game-${seed}.png`,
  })
  const kinds = [...new Set(robot.sent)].sort()
  console.log(
    `whole game ${seed}: ${robot.view.meta.turn} turns, ${robot.sent.length} commands of ${kinds.length} kinds, ` +
      `${played} cards of others shown`,
  )
  if (wanted.includes('--kinds')) console.log(kinds.join('\n'))
  return robot.problems
}

/**
 * Two people at one table with two bots: the number of new messages, writing to everybody and to one of them, and what
 * is there after a reload. The log has none of it.
 */
async function twoPeople() {
  const size = wanted.includes('--tablet') ? { size: '820x1180', touch: true } : {}
  const ann = await Robot.open(browser, { seed, name: 'Ann', ...size })
  const bo = await Robot.open(browser, { seed: seed + 1, name: 'Bo', ...size })
  const problems = []
  const ask = async (robot, path, data) => {
    const answer = await robot.page.context().request.post(`${BASE}/api/v1${path}`, { data })
    if (!answer.ok()) throw new Error(`${path}: ${answer.status()}`)
    return answer.status() === 204 ? null : answer.json()
  }
  const game = await ask(ann, '/games')
  const joined = await ask(bo, `/games/code/${game.invite_code}/join`, {})
  await ask(ann, `/games/${game.id}/start`)
  for (const robot of [ann, bo]) await robot.go(`/game/${game.id}`, `${LOOK}&lang=en`)

  const number = (robot) => robot.page.evaluate(() => document.querySelector('[data-messages] sup')?.textContent ?? '0')
  const expect = async (robot, who, wanted, when) => {
    for (let i = 0; i < 50 && (await number(robot)) !== wanted; i++) await robot.page.waitForTimeout(100)
    const shown = await number(robot)
    if (shown !== wanted) problems.push(`${when}: ${who} has ${shown} new messages, not ${wanted}`)
  }
  const open = async (robot) => {
    await robot.page.locator('[data-messages]').click()
    await robot.page.locator('[data-window="talk"]').waitFor()
  }
  const close = async (robot) => {
    await robot.page.locator('[data-window="talk"] [data-close]').click()
    await robot.page.locator('[data-window]').waitFor({ state: 'detached' })
  }
  const write = async (robot, text, to) => {
    if (to !== undefined) await robot.page.locator('[data-to]').selectOption(String(to))
    await robot.page.locator('[data-say]').fill(text)
    await robot.page.locator('[data-action="say"]').click()
    await robot.page.locator('[data-message] p', { hasText: text }).waitFor()
  }
  const read = (robot) => robot.page.locator('[data-window="talk"] [data-message] p').allInnerTexts()
  const has = async (robot, who, texts, when) => {
    const shown = await read(robot)
    if (shown.length !== texts.length || !texts.every((text, i) => shown[i].includes(text)))
      problems.push(`${when}: ${who} reads ${JSON.stringify(shown)}, not ${JSON.stringify(texts)}`)
  }

  // What the guest reads about the game is what was chosen for it, and nothing about it is a secret to them.
  await bo.page.locator('[data-info]').click()
  const facts = await bo.page
    .locator('[data-window="info"] [data-fact]')
    .evaluateAll((all) => Object.fromEntries(all.map((fact) => [fact.dataset.fact, fact.textContent])))
  const chosen = { code: game.invite_code, vp_target: String(game.vp_target), speed: 'Normal' }
  for (const [name, value] of Object.entries(chosen))
    if (facts[name] !== value) problems.push(`about the game, ${name} is ${facts[name]}, not ${value}`)
  if (!facts.map || facts.map.includes('.')) problems.push(`about the game, the map is ${facts.map}`)
  const levels = await bo.page.locator('[data-window="info"] [data-who] small').allInnerTexts()
  if (levels.filter((level) => level.includes('Easy')).length !== 2)
    problems.push(`about the game, the bots are ${JSON.stringify(levels)}, not two Easy ones`)
  await bo.page.locator('[data-window="info"] [data-close]').click()

  const theirs = joined.seats.find((seat) => seat.you).seat
  await open(ann)
  await write(ann, 'good luck all')
  await expect(bo, 'Bo', '1', 'after a message to everybody')
  await write(ann, 'only for you', theirs)
  await expect(bo, 'Bo', '2', 'after a message to Bo')
  await expect(ann, 'Ann', '0', 'with her own messages')
  await bo.page.locator('[data-log]').click()
  if (await bo.page.locator('[data-window="log"] [data-message]').count()) problems.push('the log shows messages')
  await expect(bo, 'Bo', '2', 'with the log open')
  await open(bo)
  await has(bo, 'Bo', ['good luck all', 'only for you'], 'in the window')
  await expect(bo, 'Bo', '0', 'with the window open')
  await close(bo)
  await expect(bo, 'Bo', '0', 'after closing the window')
  await close(ann)
  await open(bo)
  await write(bo, 'and to you')
  await expect(ann, 'Ann', '1', 'after an answer')
  await bo.page.reload()
  await bo.ready()
  await expect(bo, 'Bo', '0', 'after a reload')
  await open(bo)
  await has(bo, 'Bo', ['good luck all', 'only for you', 'and to you'], 'after a reload')
  for (const robot of [ann, bo]) {
    problems.push(...robot.problems)
    await robot.page.context().close()
  }
  return problems
}

const words = wanted.filter((word) => !word.startsWith('--') && !/^\d+$/.test(word))
const jobs = whole
  ? (seeds.length ? seeds : [1]).map((number) => [`whole game ${number}`, () => game(number)])
  : Object.entries(GOALS)
      .flatMap(([group, entries]) => Object.entries(entries).map(([name, goals]) => [group, name.split(' ')[0], goals]))
      .filter(([group, name]) => !words.length || words.includes(group) || words.includes(name))
      .map(([, name, goals]) => [`${name}: ${goals.join(', ')}`, () => situation(name, goals)])
if (!whole && (!words.length || words.includes('two_people'))) jobs.push(['two people and their messages', twoPeople])
if (!whole && (!words.length || words.includes('sizes'))) {
  const screen = wanted.includes('--tablet') ? { size: '820x1180', touch: true } : {}
  jobs.push(['the sizes of Tiles and pieces', () => sizes(browser, LOOK.replace(/&(tile|piece)=\w+/g, ''), screen)])
}
if (!whole && (!words.length || words.includes('played_card') || words.includes('log_card'))) {
  const screens = wanted.includes('--tablet')
    ? [{ size: '820x1180', touch: true, lang: 'uk' }]
    : [{}, { size: '1024x768', lang: 'pl' }, { size: '820x1180', touch: true, lang: 'uk' }]
  for (const screen of screens) {
    const on = screen.size ?? '1366x768'
    if (!words.length || words.includes('played_card'))
      jobs.push([`the card that was played, ${on}`, () => playedCards(browser, LOOK, screen)])
    if (!words.length || words.includes('log_card'))
      jobs.push([`the card in the log, ${on}`, () => logCards(browser, LOOK, screen)])
  }
}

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
