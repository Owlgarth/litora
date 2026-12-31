"""Open every test situation through the server, play on, restart the server, and try every change of the testing menu."""

import asyncio
import json
import sys
from collections.abc import Awaitable, Callable

from live_play import Player
from server import Json, Person, Server, expect, run_checks

# What has to happen after the first move in these situations.
FIRST_EVENTS = {
    "big_harvest": "ResourcesProduced",
    "bank_short_one_player": "ShortageApplied",
    "bank_short_several_players": "ShortageApplied",
    "draw_progress_card": "ProgressCardDrawn",
    "raiders_best_defender": "DefenderRewarded",
    "raiders_lose_bot": "CityPillaged",
    "raiders_and_seven": "RobberActivated",
    "card_vp_science": "VpCardRevealed",
    "one_point_before_victory": "GameWon",
    "capital_gained": "MetropolisAssigned",
    "capital_taken_over": "MetropolisTransferred",
}


async def open_situation(person: Person, name: str) -> Player:
    game = await person.do("POST", "/test/games", {"situation": name}, status=201)
    status = "finished" if name == "game_finished" else "in_progress"
    expect(f"{name} is a test game with the right status", (game["is_test"], game["status"]), (True, status))
    seat = next(seat["seat"] for seat in game["seats"] if seat["you"])
    return await Player(person, game["id"], seat).connect()


async def all_situations(server: Server) -> None:
    tester = await Person(server, "Tester").sign_in()
    names = [entry["name"] for entry in await tester.do("GET", "/test/situations")]
    expect("66 situations", len(names), 66)

    async def one(name: str) -> None:
        player = await open_situation(tester, name)
        if name == "game_finished":
            expect(name, player.view["meta"]["phase"], "GAME_OVER")
            return
        turn = player.view["meta"]["turn"] + 3
        await asyncio.wait_for(player.play(lambda: player.view["meta"]["turn"] >= turn), 30)
        kinds = [event["type"] for event in player.events]
        if name in FIRST_EVENTS and FIRST_EVENTS[name] not in kinds:
            raise KeyError(f"{name}: {FIRST_EVENTS[name]} did not happen, but {kinds[:12]}")
        assert player.page
        await player.page.close()

    for start in range(0, len(names), 8):
        await asyncio.gather(*(one(name) for name in names[start : start + 8]))


async def restart(server: Server) -> None:
    tester = await Person(server, "Tester").sign_in()
    player = await open_situation(tester, "seven_bandit")
    before = player.view
    server.kill()
    await server.start()
    await player.connect()
    expect("the same position after a crash", json.dumps(player.view), json.dumps(before))
    expect("and I still have to choose", player.view["pending"][0]["kind"], "choose_robber_or_pirate")


async def changes(server: Server) -> None:
    tester = await Person(server, "Tester").sign_in()
    player = await open_situation(tester, "many_cards")
    path = f"/test/games/{player.game}/changes"

    async def change(name: str, data: Json) -> None:
        await tester.do("POST", path, {"change": name, "data": data}, status=204)
        if name not in ("next_roll", "pause_bots"):
            seq = player.seq
            while player.seq == seq:
                await player.receive()

    await change("pause_bots", {"on": True})
    await change("give_cards", {"seat": 1, "cards": {"ore": 3}})
    expect("a bot gets 3 cards", player.view["players"][1]["hand_count"], 8)
    await change("take_cards", {"seat": 0, "cards": {"grain": 4}})
    expect("my Grain is gone", "grain" in player.view["me"]["hand"], False)
    await change("raiders", {"position": 6})
    expect("the Raiders", player.view["barbarians"]["position"], 6)
    await change("next_progress_card", {"card_type": "vp_science"})
    for bad in (
        {"change": "take_cards", "data": {"seat": 0, "cards": {"grain": 1}}},
        {"change": "give_cards", "data": {"seat": 0, "cards": {"ore": 99}}},
        {"change": "give_cards", "data": {"seat": 9, "cards": {"ore": 1}}},
        {"change": "raiders", "data": {"position": 7}},
        {"change": "next_roll", "data": {"marked": 7, "plain": 1, "event": "ship"}},
        {"change": "nonsense", "data": {}},
        {"change": "raiders", "data": {}},
    ):
        await tester.refused("POST", path, bad, 409, "INVALID_PARAMS")
    expect("I end my turn", (await player.send({"kind": "end_turn"}))["ok"], True)
    await asyncio.sleep(0.5)
    expect("the bots wait", player.view["meta"]["phase"], "TURN_START")
    await change("next_roll", {"marked": 1, "plain": 1, "event": "science"})
    await change("pause_bots", {"on": False})
    while not any(event["type"] == "DiceRolled" for event in player.events):
        await player.receive()
    rolled = next(event["payload"] for event in player.events if event["type"] == "DiceRolled")
    expect("the prepared roll", (rolled["marked"], rolled["plain"], rolled["event"]), (1, 1, "science"))
    checked = await asyncio.to_thread(server.run, "check-game", player.game)
    expect("the changes are saved like moves", checked.returncode, 0)


async def offer(server: Server) -> None:
    tester = await Person(server, "Tester").sign_in()
    player = await open_situation(tester, "offer_received")
    await asyncio.sleep(1)
    seq, offer = player.seq, player.view["offers"][0]
    expect("the bot waits for me in its own turn", (player.view["meta"]["active"], offer["seat"]), (1, 1))
    answer = await player.send({"kind": "respond_trade", "offer_id": offer["id"], "response": "decline"})
    expect("I decline", answer["ok"], True)
    await asyncio.wait_for(player.play(lambda: player.seq > seq + 3), 5)


async def only_test_games(server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    await anna.refused("POST", "/test/games", {"situation": "nonsense"}, 404, "NOT_FOUND")
    game = await anna.do("POST", "/games")
    path = f"/games/{game['id']}"
    await anna.do("PUT", f"{path}/seats/1", {"type": "bot"})
    await anna.do("POST", f"{path}/start")
    body = {"change": "raiders", "data": {"position": 6}}
    await anna.refused("POST", f"/test{path}/changes", body, 403, "FORBIDDEN")


async def switched_off(server: Server) -> None:
    anna = await Person(server, "Anna").sign_in()
    for method, path in (("GET", "/test/situations"), ("POST", "/test/games")):
        await anna.do(method, path, {"situation": "many_cards"} if method == "POST" else None, status=404)


CHECKS: list[tuple[str, Callable[[Server], Awaitable[None]], Json]] = [
    ("1 every situation opens and plays on", all_situations, {}),
    ("2 a crash changes nothing", restart, {}),
    ("3 every change of the testing menu", changes, {}),
    ("4 a bot waits for the answer to its offer", offer, {}),
    ("5 real games refuse changes", only_test_games, {}),
    ("6 nothing is there when it is switched off", switched_off, {"TEST_TOOLS": "false"}),
]


if __name__ == "__main__":
    sys.exit(asyncio.run(run_checks("situations", CHECKS)))
