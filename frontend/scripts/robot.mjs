// A player that sees only the screen. It finds controls by their data attributes, never by their text:
//   data-action="<command>"   a control that sends this command, or starts it
//   data-now="<command>"      the same, as a small reminder above "End turn". Only what is possible now has it
//   data-target="<place>"     a place on the map that can be tapped now
//   data-decision="<kind>"    a sheet that asks for cards
//   data-pick, data-choose    something to choose in a sheet
//   data-ready="true"         nothing moves and nothing is being sent
//   data-strength, data-defence   the two numbers of the Raiders
//   data-held="<card type>"       a progress card in my hand. The part of it that shows is the control, a card with the
//                                 attribute data-tab="cards" like the empty place
//   data-panel, data-flag     the card of a player, and why the game waits for them: "turn" or "awaited"
//   data-details              the window about one player, with data-stat, data-part, data-piece and data-level
//   data-left                 how many pieces of one kind are left, in that window
//   data-stock, data-count    the same where something is built
//   data-window               a window at the right side, opened by a small button; data-close is its ✕
//   data-log, data-messages   the buttons of the log and of the messages, with the number of what is new
//   data-info                 the button of the window about the game, with data-turn, data-who and data-fact
import { chromium } from '@playwright/test'

export const BASE = `http://localhost:${process.env.UI_PORT}`
// The order in which players see their cards. Written down here on purpose, not taken from the page.
const CARD_ORDER = ['lumber', 'brick', 'wool', 'grain', 'ore', 'paper', 'cloth', 'coin']
// What every player has at the start (CMP-30 to CMP-36). Also written down here on purpose.
const PIECES = {
  road: 15,
  ship: 15,
  settlement: 5,
  city: 4,
  city_wall: 3,
  knight_1: 2,
  knight_2: 2,
  knight_3: 2,
}
const TAB = {
  build_road: 'build',
  build_ship: 'build',
  build_settlement: 'build',
  build_city: 'build',
  build_city_wall: 'build',
  move_ship: 'build',
  recruit_knight: 'wardens',
  activate_knight: 'wardens',
  promote_knight: 'wardens',
  improve_city: 'improve',
  bank_trade: 'trade',
  propose_trade: 'trade',
  play_progress_card: 'cards',
  discard_progress_card: 'cards',
}
const WARDEN = {
  move_knight: 'move',
  displace_knight: 'move',
  chase_robber: 'chase_robber',
  chase_pirate: 'chase_pirate',
}

export const launch = () => chromium.launch({ channel: 'chrome' })

/** Always the same numbers for the same seed, so a problem can be repeated. */
export function numbers(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Robot {
  constructor(page, random) {
    this.page = page
    this.random = random
    this.sent = [] // what the page sent: commands, decision:<kind> and card:<type>
    this.problems = []
    this.view = null
    this.tapped = [] // places on the map that were tapped and still have to appear in a command
    this.said = '' // the commands since the first of these taps
    this.waiting = new Map()
    this.starter = null // who had the first turn
    this.order = null // the cards of the players when they were looked at first
    this.hand = '' // the progress cards that were looked at last
    page.on('console', (message) => message.type() === 'error' && this.problems.push(`console: ${message.text()}`))
    page.on('pageerror', (error) => this.problems.push(`error in the page: ${error.message}`))
    page.on('websocket', (socket) => {
      socket.on('framesent', ({ payload }) => this.#sent(JSON.parse(payload)))
      socket.on('framereceived', ({ payload }) => this.#received(JSON.parse(payload)))
    })
  }

  static async open(browser, { name = 'Robot', size = '1366x768', seed = 1, touch = false } = {}) {
    const [width, height] = size.split('x').map(Number)
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch })
    context.setDefaultTimeout(8000)
    const answer = await context.request.post(`${BASE}/api/v1/session`, { data: { nickname: name } })
    if (!answer.ok()) throw new Error(`sign-in: ${answer.status()}`)
    const robot = new Robot(await context.newPage(), numbers(seed))
    robot.touch = touch
    return robot
  }

  #sent({ type, id, command }) {
    if (type !== 'command') return
    const { decisions, playable_cards: cards } = this.view.legal
    let name = command.kind
    if (name === 'resolve_decision')
      name = `decision:${decisions.find((entry) => entry.id === command.decision_id)?.kind}`
    if (name === 'play_progress_card')
      name = `card:${cards.find((entry) => entry.card_id === command.card_id)?.card_type}`
    this.waiting.set(id, { name, command })
    this.said += JSON.stringify(command)
    this.sent.push(name)
  }

  #received(message) {
    if (message.view) this.view = message.view
    if (message.view?.meta.turn === 1) this.starter = message.view.meta.active
    if (message.type !== 'command_result' || message.ok) return
    const { name, command } = this.waiting.get(message.id) ?? {}
    // The game can move on between the look at the screen and the tap. Everything else must not be offered.
    if (message.error.code === 'TRADE_NO_LONGER_VALID' || message.error.code === 'UNKNOWN_DECISION') return
    this.problems.push(`the server refused ${name}: ${message.error.code} ${JSON.stringify(command)}`)
  }

  async go(path, query) {
    this.look = query
    await this.page.goto(`${BASE}${path}?${query}`)
    await this.ready()
  }

  ready = () =>
    this.page
      .locator('[data-ready="true"], [data-moment="dice"], [data-action="close_moment"]')
      .first()
      .waitFor({ state: 'attached' })
  all = (selector) => this.page.locator(selector).filter({ visible: true })
  any = async (selector) => (await this.all(selector).count()) > 0
  one = (list) => list[Math.floor(this.random() * list.length)]

  async tapOne(selector) {
    const found = this.all(selector)
    const count = await found.count()
    if (!count) return false
    const chosen = found.nth(Math.floor(this.random() * count))
    const place = await chosen.getAttribute('data-target').catch(() => null)
    // A place that no question asks for can lie outside of what is seen, with large Tiles. A person drags the map there.
    if (await chosen.getAttribute('data-spot').catch(() => null)) await this.#bring(chosen)
    try {
      await chosen.click({ timeout: 1500 })
    } catch (error) {
      if (!(await chosen.count())) return false // gone in the meantime
      // The dice of somebody can roll over it between the look and the tap. They go away, or they are tapped next.
      if (await this.any('[data-moment="dice"]')) return false
      const about = error.message.match(/<[^>]+>[^\n]*intercepts pointer events/)?.[0]
      this.problems.push(`cannot tap ${selector}: ${about ?? error.message.split('\n')[0]}`)
      return false
    }
    if (place) this.tapped.push(place)
    return true
  }

  async #bring(place) {
    const way = await place.evaluate((element) => {
      const board = element.closest('.board')
      // The part of the map that no panel covers.
      const map = board.querySelector('.free') ?? board.querySelector('.flat')
      const outer = map.getBoundingClientRect()
      const style = map.classList.contains('flat') ? getComputedStyle(map) : null
      const pad = (side) => (style ? parseFloat(style[`padding${side}`]) : 0)
      const [left, right] = [outer.left + pad('Left'), outer.right - pad('Right')]
      const [top, bottom] = [outer.top + pad('Top'), outer.bottom - pad('Bottom')]
      const { x, y, width, height } = element.getBoundingClientRect()
      const [cx, cy] = [x + width / 2, y + height / 2]
      if (cx > left && cx < right && cy > top && cy < bottom) return null
      return { from: { x: (left + right) / 2, y: (top + bottom) / 2 }, dx: cx, dy: cy }
    })
    if (!way) return
    const { from, dx, dy } = way
    await this.page.mouse.move(from.x, from.y)
    await this.page.mouse.down()
    await this.page.mouse.move(from.x + (from.x - dx), from.y + (from.y - dy), { steps: 8 })
    await this.page.mouse.up()
  }

  /** What was tapped is what has to be sent, not a place next to it. */
  checkPlaces(atTheEnd = false) {
    if (!this.said) return // for example the first of two places
    // For Bandit and Corsair the place comes with the second answer.
    if (!atTheEnd && /"target":"(robber|pirate)"/.test(this.said) && !this.said.includes('"hex"')) return
    for (const place of this.tapped)
      if (!this.said.includes(`"${place}"`)) this.problems.push(`${place} was tapped, but the page sent ${this.said}`)
    this.tapped = []
    this.said = ''
  }

  /** Every row of cards on the screen is in the usual order. */
  async checkCardOrder() {
    const rows = await this.page.evaluate(() =>
      [...document.querySelectorAll('.hand ul, .picks, .price, .cost, .deal-cards, .amount, .wizard .grid')].map(
        (row) =>
          [...row.querySelectorAll('[data-slot], [data-pick], [data-icon]')].map(
            ({ dataset }) => dataset.slot ?? dataset.pick ?? dataset.icon,
          ),
      ),
    )
    for (const row of rows) {
      const places = row.map((card) => CARD_ORDER.indexOf(card))
      if (places.some((place, i) => place < 0 || place < places[i - 1]))
        this.problems.push(`cards are not in the usual order: ${row.join(', ')}`)
    }
  }

  /**
   * My progress cards lie over each other. Every one of them can be reached where it shows, and is a whole card with its
   * picture and name. The mouse brings it to the front with its text above; a finger opens the window with all cards.
   * Looked at once for each hand.
   */
  async checkHand() {
    const { page } = this
    const hand = this.view.me.progress.map((card) => card.card_id).join()
    if (!hand || hand === this.hand) return
    // Only with nothing over the game.
    const over = '[data-moment="dice"], [data-moment="attack"], [data-decision], [data-target], .drawer, .veil'
    if (await this.any(over)) return
    const cards = page.locator('[data-held]')
    const count = this.view.me.progress.length
    for (let i = 0; i < 30 && (await cards.count()) !== count; i++) await page.waitForTimeout(100)
    if ((await cards.count()) !== count)
      return this.problems.push(`I hold ${count} progress cards, the hand shows ${await cards.count()}`)
    const covered = await page.evaluate(() => {
      const faces = [...document.querySelectorAll('[data-held] .face')].map((face) => face.getBoundingClientRect())
      return ['.shortcuts', '.hand', '.asks', '[data-panel]'].filter((selector) =>
        [...document.querySelectorAll(selector)].some((element) => {
          const other = element.getBoundingClientRect()
          return faces.some(
            (face) =>
              face.right > other.left + 1 &&
              other.right > face.left + 1 &&
              face.bottom > other.top + 1 &&
              other.bottom > face.top + 1,
          )
        }),
      )
    })
    if (covered.length) this.problems.push(`my progress cards cover ${covered.join(', ')}`)
    for (let i = 0; i < count; i++) {
      const card = cards.nth(i)
      const type = await card.getAttribute('data-held')
      // Playwright points at the middle of the part that shows, and fails if something else lies there.
      try {
        if (!this.touch) await card.hover({ timeout: 1500 })
        else if (await card.isEnabled()) {
          await card.tap({ timeout: 1500 })
          await page.locator(`.drawer [data-card="${type}"]`).first().waitFor()
          await card.tap({ timeout: 1500 })
          await page.locator('.drawer').waitFor({ state: 'detached' })
        }
      } catch (error) {
        return this.problems.push(`cannot reach the ${type} card in my hand: ${error.message.split('\n')[0]}`)
      }
      const wrong = await card.evaluate((button, touch) => {
        const face = button.querySelector('.face')
        const shape = face.offsetHeight / face.offsetWidth
        if (shape < 1.35 || shape > 1.45) return `is ${face.offsetWidth} wide and ${face.offsetHeight} high`
        const name = face.querySelector('b')
        if (!name.textContent || name.scrollWidth > name.clientWidth + 1) return 'does not show its whole name'
        if (!face.querySelector('[data-art]').clientHeight) return 'has no picture'
        if (touch) return ''
        const fits = (element) => {
          const { left, top, right, bottom } = element.getBoundingClientRect()
          return left >= 0 && top >= 0 && right <= window.innerWidth && bottom <= window.innerHeight
        }
        const text = button.nextElementSibling
        if (getComputedStyle(button).zIndex === 'auto') return 'does not come to the front'
        const shown = getComputedStyle(text).visibility === 'visible' && text.clientHeight > 0
        if (!shown && button.getAttribute('aria-expanded') !== 'true') return 'does not show its text'
        return fits(face) && fits(text) ? '' : 'does not fit on the screen with its text'
      }, this.touch)
      if (wrong) this.problems.push(`the ${type} card in my hand ${wrong}`)
    }
    if (!this.touch) await page.mouse.move(0, 0)
    this.hand = hand
  }

  /** The top of the screen says what the server says. The page can be a moment behind, so look again before judging. */
  async checkTop() {
    let wrong = ''
    for (let i = 0; i < 30; i++) {
      wrong = await this.#wrongTop()
      if (!wrong) return this.checkHand()
      if (await this.any('[data-moment="dice"]')) await this.tapOne('[data-moment="dice"]')
      else await this.page.waitForTimeout(100)
    }
    this.problems.push(wrong)
  }

  async #wrongTop() {
    const shown = await this.page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-panel]')]
      const flagged = (flag) =>
        rows.filter((row) => row.querySelector(`[data-flag="${flag}"]`)).map((row) => Number(row.dataset.panel))
      return {
        strength: Number(document.querySelector('[data-strength]')?.dataset.strength),
        defence: Number(document.querySelector('[data-defence]')?.dataset.defence),
        losing: Boolean(document.querySelector('[data-defence].bad')),
        order: rows.map((row) => Number(row.dataset.panel)),
        turn: flagged('turn'),
        awaited: flagged('awaited'),
      }
    })
    const { meta, barbarians, pending, players } = this.view
    const { strength, defence } = barbarians
    if (shown.strength !== strength || shown.defence !== defence || shown.losing !== strength > defence)
      return `the Raiders are ${strength} against ${defence}, the page shows ${JSON.stringify(shown)}`
    const over = meta.phase === 'GAME_OVER'
    const turn = over ? [] : [meta.active]
    const deciding = new Set(over ? [] : pending.map((entry) => entry.seat))
    const awaited = shown.order.filter((seat) => seat !== meta.active && deciding.has(seat))
    if (shown.turn.join() !== turn.join() || shown.awaited.join() !== awaited.join())
      return `it is the turn of ${turn}, waited for: ${awaited}; the cards say ${shown.turn} and ${shown.awaited}`
    // All players, each followed by the next seat, from the one who started (SET-01). And the same all game.
    const next = (seat, i) => i === 0 || seat === (shown.order[i - 1] + 1) % players.length
    this.order ??= shown.order
    if (shown.order.length !== players.length || !shown.order.every(next))
      return `the cards are not in playing order: ${shown.order}`
    if (this.starter !== null && shown.order[0] !== this.starter)
      return `${this.starter} started, but the cards are in this order: ${shown.order}`
    if (shown.order.join() !== this.order.join()) return `the cards have moved: ${this.order}, then ${shown.order}`
    return ''
  }

  /**
   * Pointing at the card of each player, on a tablet tapping it, opens what everybody knows about them. Going away, or
   * a second tap, closes it. The window fits on the screen, leaves the card free and says what the server says.
   */
  async checkPlayers() {
    const { page } = this
    const screen = page.viewportSize()
    const window = (seat) => page.locator(`[data-details="${seat}"]`)
    const cards = (seat) => page.locator(`[data-panel="${seat}"] > button`)
    const leave = (card) => (this.touch ? card.tap() : page.mouse.move(0, 0))
    for (const { seat } of this.view.players) {
      if (await this.any('[data-moment="dice"]')) await this.tapOne('[data-moment="dice"]')
      const card = cards(seat)
      if (this.touch) await card.tap()
      else await card.hover()
      await window(seat).waitFor()
      let wrong = ''
      for (let i = 0; i < 30; i++) {
        wrong = await this.#wrongDetails(seat)
        if (!wrong) break
        await page.waitForTimeout(100)
      }
      if (wrong) this.problems.push(wrong)
      const [box, under] = [await window(seat).boundingBox(), await card.boundingBox()]
      if (box.x < 0 || box.y < 0 || box.x + box.width > screen.width || box.y + box.height > screen.height)
        this.problems.push(`the details of seat ${seat} do not fit on the screen`)
      if (await window(seat).evaluate((element) => element.scrollHeight > element.clientHeight))
        this.problems.push(`the details of seat ${seat} are cut off`)
      const apart =
        box.x >= under.x + under.width ||
        under.x >= box.x + box.width ||
        box.y >= under.y + under.height ||
        under.y >= box.y + box.height
      if (!apart) this.problems.push(`the details of seat ${seat} cover the card`)
      await leave(card)
      await window(seat).waitFor({ state: 'detached' })
    }
    if (this.touch) return
    // From one card to the next, over the gap between them, the window never goes away.
    const [first, second] = await page.locator('[data-panel] > button').evaluateAll((buttons) =>
      buttons.slice(0, 2).map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      }),
    )
    await page.mouse.move(first.x, first.y)
    await page.locator('[data-details]').waitFor()
    await page.evaluate(() => {
      window.gone = 0
      const list = new MutationObserver(() => !document.querySelector('[data-details]') && window.gone++)
      list.observe(document.querySelector('.map'), { childList: true, subtree: true })
      window.watch = list
    })
    await page.mouse.move(second.x, second.y, { steps: 40 })
    const gone = await page.evaluate(() => (window.watch.disconnect(), window.gone))
    if (gone) this.problems.push('the details flicker when the mouse goes to the next card')
    // A click marks the pieces on the map. The window still goes with the mouse.
    const card = page.locator('[data-panel] > button').nth(1)
    await card.click()
    await page.mouse.move(0, 0)
    await page.locator('[data-details]').waitFor({ state: 'detached' })
    if ((await card.getAttribute('aria-pressed')) !== 'true') this.problems.push('a click on a card marks no pieces')
    await card.click()
    await page.mouse.move(0, 0)
  }

  async #wrongDetails(seat) {
    const shown = await this.page.locator(`[data-details="${seat}"]`).evaluate((element) => {
      const number = (found) => Number(found.textContent)
      const all = (selector, entry) => Object.fromEntries([...element.querySelectorAll(selector)].map(entry))
      return {
        stats: all('[data-stat]', (stat) => [stat.dataset.stat, number(stat)]),
        points: all('[data-part]', (part) => [part.dataset.part, number(part.querySelector('b'))]),
        levels: all('[data-level]', (track) => [track.dataset.level, number(track.querySelector('b'))]),
        pieces: all('[data-piece]', (row) => [
          row.dataset.piece,
          { map: number(row.querySelector('[data-on-map]')), left: number(row.querySelector('[data-left]')) },
        ]),
      }
    })
    const { players, board, pending } = this.view
    const player = players[seat]
    const mine = (list) => list.filter((entry) => entry.owner === seat)
    const buildings = mine(board.buildings)
    const wardens = mine(board.knights)
    const routes = mine(board.routes)
    const onMap = {
      road: routes.filter((route) => route.kind === 'road').length,
      ship: routes.filter((route) => route.kind === 'ship').length,
      settlement: buildings.filter((b) => b.kind === 'settlement' && !b.laid_down).length,
      city: buildings.filter((b) => b.kind === 'city' || b.laid_down).length,
      city_wall: buildings.filter((b) => b.wall).length,
      knight_1: wardens.filter((warden) => warden.level === 1).length,
      knight_2: wardens.filter((warden) => warden.level === 2).length,
      knight_3: wardens.filter((warden) => warden.level === 3).length,
    }
    const expected = {
      stats: {
        hand: player.hand_count,
        safe: player.hand_limit,
        progress: player.progress_count,
        route: player.route_length,
        wardens: wardens.length,
        defence: wardens.filter((warden) => warden.active).reduce((sum, warden) => sum + warden.level, 0),
      },
      points: Object.fromEntries(Object.entries(player.vp_parts).filter(([, points]) => points)),
      levels: Object.fromEntries(['science', 'trade', 'politics'].map((track) => [track, player.levels[track] ?? 0])),
      pieces: Object.fromEntries(
        Object.keys(PIECES).map((piece) => [piece, { map: onMap[piece], left: player.supply[piece] }]),
      ),
    }
    for (const [group, values] of Object.entries(expected)) {
      const sorted = (object) => JSON.stringify(Object.entries(object ?? {}).sort())
      if (sorted(values) !== sorted(shown[group]))
        return `details of seat ${seat}, ${group}: the server says ${sorted(values)}, the page ${sorted(shown[group])}`
    }
    // A Warden that was pushed away is on neither side until it has a new place (KN-33).
    const away = pending.some((entry) => entry.seat === seat && entry.kind === 'relocate_displaced_knight') ? 1 : 0
    const missing = Object.entries(PIECES).reduce(
      (sum, [piece, all]) => sum + all - onMap[piece] - player.supply[piece],
      0,
    )
    if (missing !== away) return `seat ${seat}: pieces on the map and left do not add up, ${missing} are missing`
    const total = Object.values(player.vp_parts).reduce((sum, points) => sum + points, 0)
    return total === player.vp ? '' : `seat ${seat}: the parts make ${total} points, not ${player.vp}`
  }

  /** Choose cards until the main button can be pressed. */
  async sheet() {
    const kind = await this.all('[data-decision]').first().getAttribute('data-decision')
    for (let i = 0; i < 40; i++) {
      const done = this.all('[data-decision] .main[data-action="resolve_decision"]:enabled')
      if (await done.count()) return this.tapOne('[data-decision] .main[data-action="resolve_decision"]:enabled')
      if (kind === 'choose_progress_deck')
        return this.tapOne('[data-decision] [data-action="resolve_decision"]:enabled')
      const more =
        '[data-decision] button[data-pick]:enabled, [data-decision] [data-pick] button:first-of-type:enabled, [data-decision] [data-choose][aria-pressed="false"]'
      if (!(await this.tapOne(more))) return false
    }
    return false
  }

  /** Something on the screen waits for an answer: a window, a sheet or a place. Returns false if nothing does. */
  async answer() {
    if (await this.any('[data-moment="dice"]')) return this.tapOne('[data-moment="dice"]')
    if (await this.any('[data-moment="attack"]')) {
      await this.all('[data-action="close_moment"]').first().waitFor()
      return this.tapOne('[data-action="close_moment"]')
    }
    if (await this.any('[data-decision]')) return this.sheet()
    if (await this.any('[data-target]')) {
      if (this.random() < 0.15 && (await this.any('.ask [data-action="choice"]')))
        return this.tapOne('.ask [data-action="choice"]')
      const seq = this.view.meta.seq
      this.checkPlaces()
      // A coloured dot: I can steal a card there. Two dots: I can choose from whom.
      const best = ['[data-target]:has(.seat ~ .seat)', '[data-target]:has(.seat)', '[data-target]']
      const found = await Promise.all(best.map((selector) => this.any(selector)))
      if (!(await this.tapOne(best[found.indexOf(true)]))) return false
      if (this.view.meta.seq === seq && (await this.any('.ask .main[data-action]')))
        return this.tapOne('.ask .main[data-action]')
      return true
    }
    if (await this.any('.ask [data-action="choice"]')) return this.tapOne('.ask [data-action="choice"]')
    return false
  }

  /** Start one command. Returns false if the screen does not offer it now. */
  async start(command) {
    // The same can be started with a picture at the bottom. Both ways have to work.
    if (this.random() < 0.5 && (await this.tapOne(`[data-now="${command}"]:enabled`))) {
      if (command.startsWith('card:')) await this.#wizard()
      return true
    }
    if (command.startsWith('card:')) {
      await this.openTab('cards')
      if (
        !(await this.tapOne(
          `[data-card="${command.slice(5)}"] [data-action="play_progress_card"]:not([aria-disabled="true"])`,
        ))
      )
        return false
      await this.#wizard()
      return true
    }
    if (command === 'bank_trade' || command === 'propose_trade') return this.trade(command)
    if (WARDEN[command]) {
      for (const { vertex } of this.view.board.knights.filter((knight) => knight.owner === this.view.me.seat)) {
        if (command === 'displace_knight' && !this.view.legal.knights?.displace[vertex]?.length) continue
        await this.openTab('wardens')
        await this.tapOne(`[data-warden="${vertex}"]`)
        if (await this.tapOne(`[data-action="warden_${WARDEN[command]}"]:not([aria-disabled="true"])`)) return true
      }
      return false
    }
    if (TAB[command]) await this.openTab(TAB[command])
    return this.tapOne(`[data-action="${command}"]:not([aria-disabled="true"]):enabled`)
  }

  /** Some cards ask for something before they are played. */
  async #wizard() {
    await this.tapOne('.wizard [data-die]')
    await this.tapOne('.wizard [data-action="choice"]')
  }

  async openTab(tab) {
    if (await this.any(`[data-drawer="${tab}"]`)) return
    if (!(await this.any(`[data-tab="${tab}"]`))) await this.tapOne('[data-everything]')
    // A window can open at the same moment and lock the buttons behind it. Then the game asks something else first.
    await this.tapOne(`[data-tab="${tab}"]:enabled`)
  }

  async trade(command) {
    if (await this.any('[data-side] [data-pick] button')) await this.tapOne('[data-tab="trade"]') // close it: start with nothing chosen
    await this.openTab('trade')
    const { hand } = this.view.me
    const rates = this.view.legal.bank_rates ?? {}
    const give = this.one(
      Object.keys(hand).filter((card) => hand[card] >= (command === 'bank_trade' ? (rates[card] ?? 99) : 1)),
    )
    if (!give) return false
    const get = this.one(Object.keys(hand).filter((card) => card !== give))
    await this.tapOne(`[data-side="give"] [data-pick="${give}"]`)
    for (let i = 1; command === 'bank_trade' && i < rates[give]; i++)
      await this.tapOne(`[data-side="give"] [data-pick="${give}"] button:first-of-type`)
    await this.tapOne(`[data-side="get"] [data-pick="${get}"]`)
    return this.tapOne(`[data-action="${command}"]:enabled`)
  }

  /** Something that sends nothing by itself. Returns false if it is not possible now. */
  async tap(what) {
    if (what === 'talk') return this.#talk()
    if (what === 'stats') return this.#stats()
    if (what === 'harbors') return this.#harbors()
    if (what === 'tools') return this.#tools()
    if (what === 'card_order') return this.#cardOrder()
    if (what === 'stock') return this.#stock()
    if (what === 'refuse') return this.tapOne('[data-refuse="all"][aria-pressed="false"]')
    if (what === 'refuse_poor') return this.#refusePoor()
    // An offer that nobody accepts: 1 card for many.
    await this.openTab('trade')
    const { hand } = this.view.me
    const [give, get] = Object.keys(hand).sort((a, b) => hand[b] - hand[a])
    await this.tapOne(`[data-side="give"] [data-pick="${give}"]`)
    await this.tapOne(`[data-side="get"] [data-pick="${get}"]`)
    for (let i = 1; i < 9; i++) await this.tapOne(`[data-side="get"] [data-pick="${get}"] button:first-of-type`)
    return this.tapOne('[data-action="propose_trade"]:enabled')
  }

  /**
   * Two offers, and I can pay only one. With the switch on, the other one gets a No and is never shown, also in the
   * next game on this device.
   */
  async #refusePoor() {
    const { page } = this
    const offers = page.locator('[data-offer]')
    const dear = () => this.view.offers.find((offer) => offer.receive.coin)
    const cheap = () => this.view.offers.find((offer) => offer.receive.wool)
    const check = async (when) => {
      for (let i = 0; i < 50 && !dear()?.declined.includes(this.view.me.seat); i++) await page.waitForTimeout(100)
      if (!dear()?.declined.includes(this.view.me.seat))
        this.problems.push(`${when}: the offer that I cannot pay got no No`)
      if (cheap()?.declined.includes(this.view.me.seat))
        this.problems.push(`${when}: the offer that I can pay got a No`)
      const shown = await offers.evaluateAll((all) => all.map((offer) => offer.dataset.offer))
      if (shown.join() !== cheap()?.id) this.problems.push(`${when}: the offers on the screen are ${shown}`)
    }
    await offers.nth(1).waitFor()
    await this.tapOne('[data-refuse="poor"][aria-pressed="false"]')
    await check('after the switch')
    // The same situation again, with the switch already on: the offer must not appear for a moment either.
    await page.addInitScript(() => {
      window.everShown = new Set()
      new MutationObserver(() => {
        for (const offer of document.querySelectorAll('[data-offer]')) window.everShown.add(offer.dataset.offer)
      }).observe(document, { childList: true, subtree: true })
    })
    await this.go('/test/offer_too_dear', this.look)
    await offers.first().waitFor()
    await check('in the next game')
    const ever = await page.evaluate(() => [...window.everShown])
    if (ever.join() !== cheap()?.id) this.problems.push(`an offer that I cannot pay was on the screen: ${ever}`)
    return true
  }

  /**
   * The pieces that are left stand in the windows for building and for Wardens, also while cards are missing and the
   * reason stands there too, and in the box at a place on the map.
   */
  async #stock() {
    const { page } = this
    const { supply } = this.view.players[this.view.me.seat]
    const check = async (where, pieces) => {
      const shown = await page
        .locator(`${where} [data-stock]`)
        .evaluateAll((all) => all.map((stock) => [stock.dataset.stock, Number(stock.dataset.count)]))
      const wrong = shown.filter(([piece, count]) => count !== supply[piece]).map(([piece]) => piece)
      const missing = pieces.filter((piece) => !shown.some(([name]) => name === piece))
      if (wrong.length || missing.length) this.problems.push(`${where}: wrong pieces left ${wrong}, missing ${missing}`)
    }
    await this.openTab('build')
    await page.locator('.drawer [data-stock]').first().waitFor()
    await check('.drawer', ['road', 'ship', 'settlement', 'city', 'city_wall'])
    const poor = page.locator('.drawer .tile:has(.price .short)')
    if (!(await poor.count())) this.problems.push('no tile misses a card, so there is nothing to check')
    for (const tile of await poor.all())
      if (!(await tile.locator('.why').count()) || !(await tile.locator('[data-stock]').count()))
        this.problems.push('a tile with missing cards lacks the reason or the pieces left')
    await this.openTab('wardens')
    await page.locator('.wardens [data-stock]').first().waitFor()
    await check('.wardens', ['knight_1', 'knight_2', 'knight_3'])
    await this.tapOne('.drawer h2 .round')
    await page.locator('.drawer').waitFor({ state: 'detached' })
    if (await this.any('[data-spot]')) {
      await this.tapOne('[data-spot]')
      // A spot with a ship asks to move it instead, without a box.
      if (await this.any('[data-build-here]')) {
        const offered = await page.locator('[data-build-here] [data-action]').count()
        const counted = await page.locator('[data-build-here] [data-stock]').count()
        if (offered !== counted) this.problems.push('the box at a place does not say how many pieces are left')
        await check('[data-build-here]', [])
        await this.tapOne('[data-build-here] .round')
      }
    } else this.problems.push('there is no place to tap')
    return true
  }

  /** Open the dice window after a roll, and close it. It has its own place, and the roll is counted. */
  async #stats() {
    await this.tapOne('[data-stats]')
    const window = this.page.locator('[data-dice-stats]')
    await window.locator('li.last:not([data-count="0"])').waitFor()
    await this.#checkWindow('dice')
    await this.tapOne('[data-stats]')
    await window.waitFor({ state: 'detached' })
    return true
  }

  /** A window at the right side fits on the screen, and leaves free what is needed to play. */
  async #checkWindow(name) {
    const box = await this.page.locator(`[data-window="${name}"]`).boundingBox()
    const screen = this.page.viewportSize()
    if (box.x < 0 || box.y < 0 || box.x + box.width > screen.width || box.y + box.height > screen.height)
      this.problems.push(`the ${name} window does not fit on the screen`)
    for (const other of ['.map > header', '.players', '.tools', '.trade-button', '.end']) {
      if (!(await this.any(other))) continue
      const taken = await this.all(other).first().boundingBox()
      const apart =
        box.x >= taken.x + taken.width ||
        taken.x >= box.x + box.width ||
        box.y >= taken.y + taken.height ||
        taken.y >= box.y + box.height
      if (!apart) this.problems.push(`the ${name} window covers ${other}`)
    }
  }

  /** Every harbor says what it does, under the mouse or after a tap. The box takes no tap and goes away again. */
  async #harbors() {
    const { page } = this
    const marks = page.locator('[data-harbor-mark]')
    const tip = page.locator('[data-harbor-tip]')
    const look = (mark) => (this.touch ? mark.tap() : mark.hover())
    const leave = () => (this.touch ? page.locator('.map > header').tap() : page.mouse.move(0, 0))
    const count = await marks.count()
    if (!count) this.problems.push('there is no harbor on the map')
    for (let i = 0; i < count && !this.problems.length; i++) {
      const mark = marks.nth(i)
      const type = await mark.getAttribute('data-harbor-mark')
      await look(mark)
      await page.locator(`[data-harbor-tip="${type}"]`).waitFor()
      const box = await tip.boundingBox()
      const screen = page.viewportSize()
      if (box.x < 0 || box.y < 0 || box.x + box.width > screen.width || box.y + box.height > screen.height)
        this.problems.push(`the box of a ${type} harbor does not fit on the screen`)
      const under = await mark.boundingBox()
      const [x, y] = [under.x + under.width / 2, under.y + under.height / 2]
      if (x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height)
        this.problems.push(`the box of a ${type} harbor covers the harbor`)
      const takes = await tip.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect()
        return element.contains(document.elementFromPoint(left + width / 2, top + height / 2))
      })
      if (takes) this.problems.push(`the box of a ${type} harbor takes taps`)
      await leave()
      await tip.waitFor({ state: 'detached' })
    }
    // While a place is asked for, a look at a harbor must not end the question.
    await this.start('build_road')
    await page.locator('[data-target]').first().waitFor()
    const places = await page.locator('[data-target]').count()
    await look(marks.first())
    await tip.waitFor()
    if (this.touch) await marks.first().tap()
    else await marks.first().click()
    if ((await page.locator('[data-target]').count()) !== places)
      this.problems.push('a tap on a harbor ended the question about a place')
    await this.tapOne('.go [data-action="cancel"]')
    await page.locator('[data-target]').first().waitFor({ state: 'detached' })
    return true
  }

  /**
   * The small buttons keep their places, in every language and on both maps. Each opens its window at the right side,
   * one at a time, which leaves free what is needed to play. No window at the bottom lies over the buttons.
   */
  async #tools() {
    const { page } = this
    const buttons = page.locator('.tools button')
    const places = () =>
      buttons.evaluateAll((all) =>
        all.map((button) => {
          const { x, y } = button.getBoundingClientRect()
          return `${Math.round(x)}:${Math.round(y)}`
        }),
      )
    const first = (await places()).join(' ')
    for (const language of ['uk', 'pl', 'en']) {
      await this.tapOne('[data-menu]')
      await this.tapOne(`[data-language="${language}"]`)
      for (let i = 0; i < 2; i++) {
        const [old, board] = (await page.locator('[data-board="3d"]').count()) ? ['3d', 'flat'] : ['flat', '3d']
        await this.tapOne(`[data-action="board_${board}"]`)
        await page.locator(`[data-board="${board}"]`).waitFor()
        await page.locator(`[data-board="${old}"]`).waitFor({ state: 'detached' })
        await this.tapOne('[data-action="recenter"]')
      }
      await this.tapOne('[data-menu]')
      const now = (await places()).join(' ')
      if (now !== first) this.problems.push(`the small buttons have moved, ${language}: ${first}, then ${now}`)
      await this.#windows(language)
    }
    await this.#underDrawer()
    return true
  }

  async #windows(language) {
    const { page } = this
    const buttons = page.locator('.tools button')
    const open = page.locator('[data-window]')
    const names = []
    for (let i = 0; i < (await buttons.count()); i++) {
      await buttons.nth(i).click()
      await buttons.nth(i).and(page.locator('[aria-pressed="true"]')).waitFor()
      if ((await open.count()) !== 1) this.problems.push(`${await open.count()} windows are open, ${language}`)
      names.push(await open.first().getAttribute('data-window'))
      await this.#checkWindow(names.at(-1))
      if (names.at(-1) === 'info') await this.#checkInfo()
    }
    if (new Set(names).size !== names.length) this.problems.push(`two buttons open the same window: ${names}`)
    // The last one is still open. It closes with its ✕, with Escape and with its button.
    const last = buttons.last()
    for (const close of [
      () => this.tapOne('[data-window] [data-close]'),
      () => page.keyboard.press('Escape'),
      () => last.click(),
    ]) {
      if (!(await open.count())) await last.click()
      await open.first().waitFor()
      await close()
      await open.waitFor({ state: 'detached' })
    }
  }

  /** The window about the game says what the server says: the turn, and every player with the level of a bot. */
  async #checkInfo() {
    const window = this.page.locator('[data-window="info"]')
    const turn = await window.locator('[data-turn]').getAttribute('data-turn')
    if (Number(turn) !== this.view.meta.turn) this.problems.push(`the turn is ${this.view.meta.turn}, shown: ${turn}`)
    const shown = await window.locator('[data-who]').evaluateAll((all) => all.map((who) => Number(who.dataset.who)))
    const seats = this.view.players.map((player) => player.seat)
    if (shown.slice().sort().join() !== seats.join()) this.problems.push(`the game has ${seats}, shown: ${shown}`)
  }

  /** The trade table waits under a window, and a window that is open at the bottom leaves the small buttons free. */
  async #underDrawer() {
    const { page } = this
    await this.openTab('trade')
    await page.locator('.drawer [data-side]').first().waitFor()
    await this.tapOne('[data-stats]')
    await page.locator('.drawer').waitFor({ state: 'hidden' })
    await this.tapOne('[data-window] [data-close]')
    await page.locator('.drawer').waitFor()
    await this.tapOne('[data-stats]')
    await this.tapOne('[data-tab="trade"]') // brings the trade table to the front again
    await page.locator('.drawer').waitFor()
    if (await page.locator('[data-window]').count()) this.problems.push('a window stays over the trade table')
    await this.tapOne('.drawer h2 .round')
    await this.openTab('build')
    await page.locator('.drawer').waitFor()
    await page.waitForTimeout(300) // it rises into its place
    const covered = await page.locator('.tools button').evaluateAll((all) =>
      all.filter((button) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        return !button.contains(document.elementFromPoint(left + width / 2, top + height / 2))
      }),
    )
    if (covered.length) this.problems.push(`${covered.length} small buttons are covered by the window for building`)
    await this.tapOne('.drawer h2 .round')
    await page.locator('.drawer').waitFor({ state: 'detached' })
  }

  /** My hand, both sides of the trade table and the list of costs: everywhere the same order of cards. */
  async #cardOrder() {
    const hand = await this.all('.hand [data-slot]').evaluateAll((slots) => slots.map((slot) => slot.dataset.slot))
    if (hand.join() !== CARD_ORDER.join()) this.problems.push(`my cards are in this order: ${hand.join(', ')}`)
    await this.openTab('trade')
    await this.page.locator('[data-side="get"] [data-pick]').first().waitFor()
    await this.checkCardOrder()
    await this.tapOne('[data-tab="trade"]')
    await this.openTab('info')
    await this.page.locator('.info .price').first().waitFor()
    await this.checkCardOrder()
    await this.tapOne('.drawer h2 .round')
    await this.page.locator('.drawer').waitFor({ state: 'detached' })
    return true
  }

  /**
   * Give an emoji to an event in the log and take it back, then look at the messages, which have their own window. Alone
   * with bots, there is nobody to write to, and it says so.
   */
  async #talk() {
    const { page } = this
    await this.tapOne('[data-log]')
    if (await this.any('[data-say]')) this.problems.push('the log has a line to write')
    const line = page.locator('[data-event]').last()
    const give = async () => {
      await line.locator('[data-react]').click()
      await line.locator('[data-emoji="swords"]').click()
    }
    await give()
    await line.locator('[data-given="swords"][aria-pressed="true"]').waitFor()
    await give()
    await line.locator('[data-given]').waitFor({ state: 'detached' })
    await this.tapOne('[data-messages]')
    await page.locator('[data-window="talk"] [data-nobody]').waitFor()
    if (await this.any('[data-event]')) this.problems.push('the messages show what happened')
    if (await this.any('[data-say]')) this.problems.push('there is a line to write, but only bots would read it')
    await this.tapOne('[data-messages]')
    await page.locator('[data-window]').waitFor({ state: 'detached' })
    return true
  }

  /** What a person could press now, in all tabs. */
  offers() {
    const { legal } = this.view
    const { build, knights, improve, move_ship: ships } = legal
    const list = []
    for (const [what, entry] of Object.entries(build ?? {}))
      if (entry.affordable && (entry.edges ?? entry.vertices).length) list.push(`build_${what}`)
    for (const what of ['recruit', 'activate', 'promote'])
      if (knights?.[what].affordable && knights[what].vertices.length) list.push(`${what}_knight`)
    if (Object.keys(ships ?? {}).length) list.push('move_ship')
    if (Object.values(improve ?? {}).some((track) => track.allowed && track.affordable)) list.push('improve_city')
    for (const card of legal.playable_cards) list.push(`card:${card.card_type}`)
    return list
  }
}
