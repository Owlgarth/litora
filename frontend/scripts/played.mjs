// The whole card that everybody sees when somebody plays it, and that I see when I draw one. Checks:
//   playedCards   in prepared positions, with cards that this file sends to the page as if another player had played them,
//                 or as if I had drawn them. Nobody but that file decides when, so it can look at every case on every run.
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
    draw(card) {
      this.send('ProgressCardDrawn', { seat: view.me.seat, track: 'science', card_type: card })
    },
    card: (type) => page.locator(`[data-moment="card"]:has([data-card="${type}"])`),
    /** Whether the card lies where a button or a marked place of the game would be tapped. */
    async check(when) {
      const covered = await page.evaluate(() => {
        const found = []
        for (const target of document.querySelectorAll('.game button:not(:disabled), .game [data-target]')) {
          if (target.closest('.played, .received')) continue
          const { x, y, width, height } = target.getBoundingClientRect()
          if (!width || !height) continue
          if (document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.played, .received'))
            found.push(target.getAttribute('data-action') ?? target.getAttribute('data-target') ?? target.textContent)
        }
        return found
      })
      if (covered.length) robot.problems.push(`${when}: a card covers ${covered.join(', ')}`)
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
  // What I draw has a place of its own: what others play does not push it out.
  await scene('many_cards', async (seat) => {
    const { page } = seat
    const mine = page.locator('.received [data-moment="card"]')
    seat.draw('free_wall')
    await appears(seat, 'free_wall', '')
    seat.play('activate_all_knights')
    seat.play('commodity_exchange')
    seat.play('leaders_discard', 2)
    seat.draw('free_roads')
    await appears(seat, 'free_roads', '')
    await appears(seat, 'leaders_discard', 'Nils')
    if ((await mine.count()) !== 2) seat.problems.push('my two cards are not at their own place')
    if ((await page.locator('.played [data-moment="card"]').count()) !== 2)
      seat.problems.push('the cards of the others are not at their own place')
    await seat.check('with two cards at each place')
    await page.locator('[data-log]').click()
    await seat.check('with two cards at each place and the log')
    await page.locator('[data-window="log"] [data-close]').click()
    await page.locator('.trade-button').click()
    await seat.check('with two cards at each place and the trade table')
  })
  // A question for me, a question about the map, and offers: the card can be read, and everything can be tapped.
  for (const [name, type] of [
    ['seven_discard', 'leaders_discard'],
    ['warden_pushed_away', 'force_displace'],
    ['offer_with_counter', 'commodity_exchange'],
  ]) {
    await scene(name, async (seat) => {
      seat.play(type)
      seat.draw('free_wall')
      await appears(seat, type, 'Bo')
      await appears(seat, 'free_wall', '')
      await seat.check('next to the question')
      for (const card of [type, 'free_wall']) {
        const free = await seat.card(card).evaluate((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect()
          return [...document.querySelectorAll('.drawer:not([hidden]), .offer-tray, .hand, .held-card')].every(
            (other) => {
              const box = other.getBoundingClientRect()
              return box.right <= left || box.left >= right || box.bottom <= top || box.top >= bottom
            },
          )
        })
        if (!free) seat.problems.push(`${card} and what is mine or asks me lie on each other`)
      }
    })
  }
  return problems
}

/** The card that a click on its name in the log shows. Every case on the given screen. */
export async function logCards(browser, look, screen) {
  const problems = []
  const words = texts(screen.lang ?? 'en')

  /** What can be done with a card in the log. `robot` or `seat`: whatever has a page and a list of problems. */
  const tools = ({ page, problems: found }) => {
    const name = (type) => page.locator(`[data-window="log"] [data-show-card="${type}"]`)
    const card = page.locator('.looked [data-card]')
    const log = page.locator('[data-window="log"]')
    return {
      name,
      card,
      log,
      async open(type) {
        await name(type).click()
        await this.shows(type)
      },
      async shows(type) {
        await page.locator(`.looked [data-card="${type}"]`).waitFor({ timeout: 2000 })
        const text = await card.innerText()
        if (!text.includes(words[type])) found.push(`${type} in the log reads ${JSON.stringify(text)}`)
      },
      async gone(how) {
        await card.waitFor({ state: 'detached', timeout: 2000 }).catch(() => found.push(`the card stays after ${how}`))
        if (!(await log.count())) found.push(`the log closed with the card after ${how}`)
      },
      /** Whether the card lies on the log, on a button, or on a marked place. */
      async check(when) {
        const covered = await page.evaluate(() => {
          const looked = document.querySelector('.looked').getBoundingClientRect()
          const list = []
          for (const other of document.querySelectorAll(
            '[data-window="log"], .played > button, .received > button, .offer-tray, footer',
          )) {
            const box = other.getBoundingClientRect()
            if (!box.width || !box.height) continue
            if (
              box.right > looked.left &&
              box.left < looked.right &&
              box.bottom > looked.top &&
              box.top < looked.bottom
            )
              list.push(other.className)
          }
          for (const target of document.querySelectorAll('.game button:not(:disabled), .game [data-target]')) {
            if (target.closest('.looked')) continue
            const { x, y, width, height } = target.getBoundingClientRect()
            if (!width || !height) continue
            if (document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.looked'))
              list.push(target.getAttribute('data-action') ?? target.textContent)
          }
          return list
        })
        if (covered.length) found.push(`${when}: the card of the log covers ${covered.join(', ')}`)
      },
    }
  }

  // A card that I really play: its name in the log shows it, and Escape closes the card but not the log.
  const robot = await Robot.open(browser, screen)
  await robot.go('/test/card_free_wall', `${look}&lang=${screen.lang ?? 'en'}`)
  await (async () => {
    const { page } = robot
    const log = tools(robot)
    for (let i = 0; i < 20 && !robot.sent.includes('card:free_wall'); i++) {
      await robot.ready()
      if (!(await robot.answer())) await robot.start('card:free_wall')
    }
    await robot.ready()
    await page.locator('[data-log]').click()
    await log.open('free_wall')
    await log.check('after my own card')
    await page.keyboard.press('Escape')
    await log.gone('Escape')
  })().catch((error) => robot.problems.push(error.message.split('\n')[0]))
  problems.push(...robot.problems.map((problem) => `card_free_wall: ${problem}`))
  await robot.page.context().close()

  // Made-up lines, to have two cards, a secret one, and one with a place.
  const seat = await table(browser, 'many_cards', look, screen)
  await (async () => {
    const { page } = seat
    const log = tools(seat)
    seat.send('ProgressCardDrawn', { seat: 1, track: 'science' })
    seat.send('ProgressCardDrawn', { seat: 0, track: 'science', card_type: 'free_wall' })
    seat.play('commodity_exchange')
    seat.send('ProgressCardPlayed', { seat: 2, card_type: 'leaders_discard', hex: '0,0' })
    // The cards that the others play lie on the screen too: the one of the log has to leave them room.
    await seat.card('leaders_discard').waitFor()
    await page.locator('[data-log]').click()
    if ((await page.locator('[data-window="log"] [data-show-card]').count()) !== 3)
      seat.problems.push('not exactly the three known cards can be tapped')

    await log.open('commodity_exchange')
    await log.check('with two cards that were just played')
    await log.open('free_wall')
    await log.name('free_wall').click()
    await log.gone('its name')
    await log.open('free_wall')
    await page.locator('.looked [data-close-card]').click()
    await log.gone('the ✕')
    await log.open('free_wall')
    await log.card.click()
    await log.gone('a tap on it')

    await log.name('commodity_exchange').focus()
    await page.keyboard.press('Enter')
    await log.shows('commodity_exchange')
    await page.keyboard.press('Escape')
    await log.gone('Escape')
    if (!(await log.name('commodity_exchange').evaluate((button) => button === document.activeElement)))
      seat.problems.push('the keyboard loses its place with the card')

    await page.locator('[data-window="log"] [data-place="0,0"]').click()
    if (await log.card.count()) seat.problems.push('the sign for the place opens the card')
    await log.open('leaders_discard')

    await page.locator('[data-window="log"] [data-close]').click()
    await log.card.waitFor({ state: 'detached', timeout: 2000 })
    await page.locator('[data-log]').click()
    if (await log.card.count()) seat.problems.push('the card is back with the log')
    await log.open('free_wall')
    await page.keyboard.press('Escape')
    await log.gone('Escape')
    await page.keyboard.press('Escape')
    await log.log.waitFor({ state: 'detached', timeout: 2000 })
  })().catch((error) => seat.problems.push(error.message.split('\n')[0]))
  problems.push(...seat.problems.map((problem) => `many_cards: ${problem}`))
  await seat.close()
  return problems
}
