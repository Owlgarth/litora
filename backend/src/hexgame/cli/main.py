import argparse
import asyncio
import json
from pathlib import Path
from uuid import UUID

from hexgame.engine.version import ENGINE_VERSION


def main() -> int:
    parser = argparse.ArgumentParser(prog="hexgame")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("version")
    commands.add_parser("openapi")
    migrate = commands.add_parser("migrate", help="create or change the tables of the database")
    migrate.add_argument("--check", action="store_true", help="only compare the tables with the code")
    check_game = commands.add_parser("check-game", help="play a saved game again and compare every position")
    check_game.add_argument("game", type=UUID)
    show_game = commands.add_parser("show-game", help="list the moves of a saved game")
    show_game.add_argument("game", type=UUID)
    show_game.add_argument("--step", type=int, help="show the whole position after this move")
    device = commands.add_parser("device-code", help="a code that signs somebody in, when no device of theirs is")
    device.add_argument("who", help="the email, or the username of the profile")
    commands.add_parser("dev-user", help="make the profile for testing, if the test tools are on")
    local = commands.add_parser("local", help="play on this computer, without PostgreSQL and Docker")
    local.add_argument("--lan", action="store_true", help="others in your network can join")
    local.add_argument("--data", type=Path, help="the folder of the saved games")
    local.add_argument("--page", type=Path, help="the folder of the built page")
    local.add_argument("--port", type=int, help="the port to try first")
    args = parser.parse_args()
    if args.command == "version":
        print(f"engine {ENGINE_VERSION}")
    if args.command == "openapi":
        from hexgame.api.app import create_app

        print(json.dumps(create_app().openapi(), indent=2, sort_keys=True))
    if args.command == "migrate":
        # Imported here, so that the other commands do not load the whole database library.
        from hexgame.db.migrate import check
        from hexgame.db.migrate import migrate as run_migrations
        from hexgame.settings import get_settings

        url = get_settings().database_url
        if args.check:
            check(url)
        else:
            run_migrations(url)
    if args.command == "check-game":
        from hexgame.cli.games import check_game as check_saved

        return asyncio.run(check_saved(args.game))
    if args.command == "show-game":
        from hexgame.cli.games import show_game as show_saved

        return asyncio.run(show_saved(args.game, args.step))
    if args.command == "device-code":
        from hexgame.cli.accounts import device_code

        return asyncio.run(device_code(args.who))
    if args.command == "dev-user":
        from hexgame.cli.accounts import dev_user

        return asyncio.run(dev_user())
    if args.command == "local":
        from hexgame.cli.local import serve

        return serve(args.data, args.page, args.port, lan=args.lan)
    return 0
