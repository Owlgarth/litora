// The whole card that everybody sees when somebody plays it. Two checks:
//   playedCards   in prepared positions, with cards that this file sends to the page as if another player had played them.
//                 Nobody but that file decides when, so it can look at every case on every run.
//   watchCards    in whole games: every card that bots really play has to appear with its text.
import { readFileSync } from 'node:fs'
import { BASE, Robot } from './robot.mjs'

const texts = (lang) => JSON.parse(readFileSync(new URL(`../src/i18n/${lang}/cards.json`, import.meta.url)))

/** Remembers every card that was ever on the screen. Before the page is opened. */
const remember = (page) =>
  page.addInitScript(() => {
    window.__cards = []
    const seen = new WeakSet()
    new MutationObserver(() => {
      for (const card of document.querySelectorAll('[data-moment="card"]')) {
        if (seen.has(card)) continue
        seen.add(card)
        window.__cards.push({
          card: card.querySelector('[data-card]')?.dataset.card,
          text: card.querySelector('p')?.textContent ?? '',
        })
      }
    }).observe(document, { childList: true, subtree: true })
  })

/** Call it before the game starts, and the function that it returns when the game is over. */
export async function watchCards(robot) {
  await remember(robot.page)
  const played = []
  let me = null
  robot.page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const message = JSON.parse(payload)
      if (message.type === 'welcome') me = message.seat
      for (const { type, payload: data } of message.type === 'update' ? message.events : []) {
        if (type === 'VpCardRevealed' || (type === 'ProgressCardPlayed' && data.seat !== me))
          played.push(data.card_type)
      }
    }),
  )
  return async () => {
    const shown = await robot.page.evaluate(() => window.__cards)
    const texts_ = texts('en')
    for (const card of new Set(played)) {
      const times = played.filter((type) => type === card).length
      const right = shown.filter((entry) => entry.card === card && entry.text === texts_[card]).length
      if (right < times)
        robot.problems.push(`${card} was played ${times} times, and shown with its text ${right} times`)
    }
    return played.length
  }
}

/** Open a prepared position, with a way to send the page what the server would send when somebody plays a card. */
async function table(browser, name, look, { size = '1366x768', touch = false, lang = 'en' } = {}) {
  const robot = await Robot.open(browser, { size, touch })
  const { page } = robot
  await remember(page)
  let view = null
  let seq = 0
  let toPage = null
  await page.routeWebSocket(/\/ws\//, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => server.send(message))
    server.onMessage((message) => {
      const data = JSON.parse(message)
      view = data.view ?? view
      seq = data.type === 'welcome' ? data.seq : data.type === 'update' ? data.to_seq : seq
      socket.send(message)
    })
    toPage = (data) => socket.send(JSON.stringify(data))
  })
  await page.goto(`${BASE}/test/${name}?${look}&lang=${lang}`)
  await page.locator('[data-ready="true"]').waitFor({ state: 'attached' })

  return {
    page,
    problems: robot.problems,
    /** An event of its own, between two real ones, so that nothing that the server sends later is lost. */
    send(type, payload) {
      seq += 0.01
      const meta = { ...view.meta, seq }
      toPage({ type: 'update', from_seq: seq, to_seq: seq, events: [{ seq, type, payload }], view: { ...view, meta } })
    },
    play(card, seat = 1) {
      this.send('ProgressCardPlayed', { seat, card_type: card })
    },
    card: (type) => page.locator(`[data-moment="card"]:has([data-card="${type}"])`),
    /** Whether the card lies where a button or a marked place of the game would be tapped. */
    async check(when) {
      const covered = await page.evaluate(() => {
        const found = []
        for (const target of document.querySelectorAll('.game button:not(:disabled), .game [data-target]')) {
          if (target.closest('.played')) continue
          const { x, y, width, height } = target.getBoundingClientRect()
          if (!width || !height) continue
          if (document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.played'))
            found.push(target.getAttribute('data-action') ?? target.getAttribute('data-target') ?? target.textContent)
        }
        return found
      })
      if (covered.length) robot.problems.push(`${when}: the card covers ${covered.join(', ')}`)
    },
    close: () => page.context().close(),
  }
}

/** Every case on the given screen. */
export async function playedCards(browser, look, screen) {
  const problems = []
  const words = texts(screen.lang ?? 'en')
  async function scene(name, run) {
    const seat = await table(browser, name, look, screen)
    await run(seat).catch((error) => seat.problems.push(error.message.split('\n')[0]))
    problems.push(...seat.problems.map((problem) => `${name}: ${problem}`))
    await seat.close()
  }
  const appears = async (seat, type, who) => {
    await seat.card(type).waitFor({ timeout: 3000 })
    const shown = await seat.card(type).innerText()
    if (!shown.includes(words[type]) || !shown.includes(who))
      seat.problems.push(`${type} of ${who} reads ${JSON.stringify(shown)}`)
  }
  const nothing = async (seat, why) => {
    await seat.page.waitForTimeout(400)
    if (await seat.page.locator('[data-moment="card"]').count()) seat.problems.push(`${why} is on the screen`)
  }

  await scene('many_cards', async (seat) => {
    const { page } = seat
    seat.play('activate_all_knights', 0)
    await nothing(seat, 'my own card')
    seat.send('ProgressCardDrawn', { seat: 1, track: 'science' })
    seat.send('ProgressCardDrawn', { seat: 1, track: 'science', card_type: 'free_wall' })
    await nothing(seat, 'the card that somebody else drew')

    seat.play('activate_all_knights')
    await appears(seat, 'activate_all_knights', 'Bo')
    if (!(await page.locator('.game[data-ready="true"]').count())) seat.problems.push('the game waits for the card')
    await seat.check('on the calm screen')
    await page.waitForTimeout(3500)
    if (!(await seat.card('activate_all_knights').count())) seat.problems.push('the card is gone before it can be read')
    await seat.card('activate_all_knights').waitFor({ state: 'detached', timeout: 12_000 })

    seat.play('commodity_exchange')
    await appears(seat, 'commodity_exchange', 'Bo')
    await seat.card('commodity_exchange').click()
    await seat.card('commodity_exchange').waitFor({ state: 'detached', timeout: 1000 })

    seat.play('commodity_exchange', 1)
    seat.play('leaders_discard', 2)
    await appears(seat, 'commodity_exchange', 'Bo')
    await appears(seat, 'leaders_discard', 'Nils')
    await seat.check('with two cards')
    await page.locator('[data-log]').click()
    await seat.check('with two cards and the log')
    await page.locator('[data-window="log"] [data-close]').click()
    await page.locator('.trade-button').click()
    await seat.check('with two cards and the trade table')
  })
  // A question for me, a question about the map, and offers: the card can be read, and everything can be tapped.
  for (const [name, type] of [
    ['seven_discard', 'leaders_discard'],
    ['warden_pushed_away', 'force_displace'],
    ['offer_with_counter', 'commodity_exchange'],
  ]) {
    await scene(name, async (seat) => {
      seat.play(type)
      await appears(seat, type, 'Bo')
      await seat.check('next to the question')
      const free = await seat.card(type).evaluate((card) => {
        const { left, right, top, bottom } = card.getBoundingClientRect()
        return [...document.querySelectorAll('.drawer:not([hidden]), .offer-tray')].every((other) => {
          const box = other.getBoundingClientRect()
          return box.right <= left || box.left >= right || box.bottom <= top || box.top >= bottom
        })
      })
      if (!free) seat.problems.push('the card and what asks me lie on each other')
    })
  }
  return problems
}
