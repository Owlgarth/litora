import argparse
import json

from hexgame.engine.version import ENGINE_VERSION


def main() -> int:
    parser = argparse.ArgumentParser(prog="hexgame")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("version")
    commands.add_parser("openapi")
    migrate = commands.add_parser("migrate", help="create or change the tables of the database")
    migrate.add_argument("--check", action="store_true", help="only compare the tables with the code")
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
    return 0
