# Litora: Sail and Settle

A web-based multiplayer game of island building and trading, with a Python backend and a browser client.

## Status

The first playable version. Whole games work in the browser, against bots or other people.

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

Open http://localhost:5210. To play with others in the same network, start it with `./dev.sh up --lan` and give them the
address that it prints. Only the page can be reached from there, not the server or the database. Do not use it in a public
network: whoever opens the page can play.

The database keeps running when you stop the server and client with:

```bash
./dev.sh down
```

Run `./dev.sh check` before every commit. Run `./dev.sh` for the list of all commands.

Ports and the database settings are in `.env`. If your `.env` is older than `example.env`, copy the missing lines.

## Play without the development tools

```bash
./dev.sh local
```

builds the page once and starts one server that serves it together with the game, as the installed version will. It
needs no Node server, PostgreSQL or Docker, and prints its address. With `--lan`, others in your network can join: they
open the address in your network, and so do you, so that the invite line shows it. Do not use it in a public network.
Ctrl+C stops it. The saved games stay in `tmp/local/`.

The command behind it is `hexgame local`. Without `--data`, it saves in the folder that the system has for the data of
programs. `./dev.sh proof local` checks it.

## The packaged program

```bash
./dev.sh package
```

puts the server with Python, its libraries and the built page into `tmp/package/hexgame/`. It needs nothing else: copy the
folder to a computer with the same system and processor, and `hexgame local` in it plays as above, with the saved games
in the folder that the system has for the data of programs. Each system builds its own. `./dev.sh proof package` builds
it and plays it, and `.github/workflows/package.yml` does that on Linux, macOS and Windows.

The Linux package is for Ubuntu 24.04 and newer, and for Arch Linux and SteamOS on x86-64. It is built on Ubuntu 24.04
with the Python of uv, and GitHub also plays it in containers of Ubuntu 24.04 and Arch Linux. A package built on a
newer system may not start on an older one.

## Profiles

For testing, `./dev.sh up` and `./dev.sh backend` make one profile in the database if it is not there: sign in with
`dev@litora.local` and the password `litora-dev`. This happens only with `TEST_TOOLS=true`, also with `--lan`, and never
with `./dev.sh local`.

Players sign up with a username, an email and a password, and sign in with the email and the password. Others see only
the username. Each username is used once, and friends can be asked by it. Invitations, friend requests and news of an accepted one are
under the bell at the top of every page outside a game. The server sends no email. A signed-in device can
make a code that signs in another one, and there a new password can be set. Such a code works once, for 2 minutes, and
can be deleted before. If nobody's device is signed in any more, make one on the server, which works for 10 minutes:

```bash
./dev.sh hexgame device-code <email or username>
```

## Database

PostgreSQL, unless `.env` gives the full path of a file in `SQLITE_FILE`: then everything is saved in this one SQLite
file, and Docker is not needed. The server has to work with both.

- A change of the tables needs a step in `backend/src/hexgame/db/migrations/versions/` for PostgreSQL and one with the
  same number in `versions_sqlite/`, with the same rules and guards.
- SQLite has no row locks. There, the server runs one transaction at a time: never open a transaction while another one
  of the same request is still open.
- Write queries that both understand. An insert with `ON CONFLICT` is built with `insert_into`, and how long ago
  something was with `SecondsSince`.
- `./dev.sh proof --sqlite <name>` runs a proof with a database on SQLite. `./dev.sh proof database` checks that the
  database refuses impossible things and that nothing is lost when many save at once. `./dev.sh check --all` runs every
  proof with a database on PostgreSQL, and the tables, `database` and `lobby` on SQLite too. After a change that could
  behave differently there, run the others with `--sqlite`.

## Tutorial and rulebook

The start page has both. The tutorial is a prepared game against two bots: `backend/src/hexgame/services/tutorial.py` has
its position, its dice and every move, and the server refuses all others. The texts are in
`frontend/src/i18n/<lang>/tutorial.json`, one for each lesson. After a change, run `./dev.sh proof tutorial` and
`./dev.sh proof play tutorial`.

The rulebook (`/rules`, also for printing or as a PDF) and the question marks in the game show the same topics, from
`frontend/src/rules/` and `rules.json`. When a rule in `docs/rules/` changes, change its topic too.

## AI bots

The bots of this repository are Easy and Medium. A stronger bot, "AI", can come from a service of its own, which is not a
part of this repository. Set its address `AI_BOTS_URL` and its key `AI_BOTS_KEY` in `.env`, and start the server again.
Without them, everything else works, and the server never contacts anybody.

For every AI bot, the host also chooses an effort in the waiting room: low, medium, high or max. It says how hard the bot
thinks, and holds for the whole game. What it means is up to the service.

`backend/src/hexgame/services/ai.py` is the whole connection. For every move of such a seat, the server sends
`POST /v1/command` with what this seat can see (the map, the position and the events so far) and the `effort` of the seat.
It never sends names, messages or emojis. The answer is `{"command": ..., "comment": ..., "away": false}`. The command and
the comment may be null. With `away`, the players see that the AI does not think for itself at the moment. The engine
checks the command like that of a person. Without a good answer, the Medium bot plays. When several AI bots have a trade
offer to answer, they are all asked at the same time. `GET /v1/status` says whether the service is there.
`./dev.sh proof ai` checks all of it with a stand-in.

## Deploy to a server

Not available yet.

## License

The code is under the Apache License 2.0, see `LICENSE`. `NOTICE` says what it does not cover.

## Rules for changes

- Never commit `.env` files, API keys or other secrets.
- Texts for players go into `frontend/src/i18n/`, never into a component. Every text is needed in all languages there:
  English, Ukrainian and Polish. `./dev.sh proof translations` compares them.
- The engine uses only Python's standard library.
