# Litora: Sail and Settle

A web-based multiplayer game of island building and trading, with a Python backend and a browser client.

## Status

The first playable version. Whole games work in the browser, against Easy bots or other people.

## Layout

| Path | Holds |
|---|---|
| `backend/` | Python server, game engine and bots |
| `frontend/` | React and TypeScript client |
| `tools/` | Checks that `./dev.sh check` runs |
| `dev.sh` | The one entry point for local work |
| `docs/rules/` | The rules of the game. Code and tests refer to them by ID |

## Run locally

Needed: uv, Node 22.22 or newer, pnpm, Docker for the database, and Google Chrome for screenshots.

```bash
./dev.sh setup
./dev.sh up
```

Open http://localhost:5210. The database keeps running when you stop the server and client with:

```bash
./dev.sh down
```

Run `./dev.sh check` before every commit. Run `./dev.sh` for the list of all commands.

Ports and the database settings are in `.env`. If your `.env` is older than `example.env`, copy the missing lines.

## Deploy to a server

Not available yet.

## Rules for changes

- Never commit `.env` files, API keys or other secrets.
- Texts for players go into `frontend/src/i18n/en/`, never into a component.
- The engine uses only Python's standard library.
