import argparse
import json

from hexgame.engine.version import ENGINE_VERSION


def main() -> int:
    parser = argparse.ArgumentParser(prog="hexgame")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("version")
    commands.add_parser("openapi")
    args = parser.parse_args()
    if args.command == "version":
        print(f"engine {ENGINE_VERSION}")
    if args.command == "openapi":
        from hexgame.api.app import create_app

        print(json.dumps(create_app().openapi(), indent=2, sort_keys=True))
    return 0
