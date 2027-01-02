#!/usr/bin/env bash
# The one entry point for local work. Run ./dev.sh without arguments for the list of commands.
# It has to run with bash 3.2, the version that macOS ships: no mapfile, no associative arrays.
set -euo pipefail
cd "$(dirname "$0")"

TYPES=frontend/src/api/generated/openapi.ts

usage() {
    cat <<'EOF'
Usage: ./dev.sh <command> [args]

Start
  up [--lan]          Start database, server and client in the background and wait until they answer.
                      --lan: other people in your network can play too. The page does not follow changes then
  down                Stop server and client. The database keeps running
  local [--lan]       Build the page and play on the server alone, as the installed version does: no Node server, no
                      PostgreSQL, no Docker. Ctrl+C stops it. Its saved games are in tmp/local/
  package             Build the program of this system that the installed version will start: the server with Python
                      and the page in one folder, tmp/package/hexgame/
  db [stop]           Start or stop only the database. The saved games stay
  backend, frontend   Start one of them in this terminal. Both reload when a file changes

Tools
  setup               Install the packages of both parts and create .env
  hexgame <args>      The command line tool of the server, for example: migrate, show-game <id>, check-game <id>
  pnpm <args>         pnpm in frontend/
  gen-types           Write the TypeScript types of the API again

Quality
  lint                Format the code and fix what can be fixed
  check [--all]       Check format, types, layers, names and the engine. --all adds the database,
                      the server and the production build, on PostgreSQL. The tables, database and lobby also on SQLite
  proof <name>        Run one proof and print its details. With --sqlite, a proof with a database uses SQLite:
                      layers, names, shortcuts   how the code is built
                      translations               every language has all texts
                      pictures                   every progress card has a picture of its own
                      foundation, map            the base of the engine, and a new board as text
                      examples, PRD-07           all worked examples, or those of one rule or card
                      random [--games 200]       whole games with random and forbidden moves
                      rules                      which rules have no example yet
                      secrets                    nobody sees what the rules keep secret
                      bots [--games 100]         bots play whole games. --bots medium,easy,easy,easy is a tournament
                      bot-examples               what the bot does in clear positions
      database [2 3]             the database refuses impossible things, and nothing is lost when many save at once
                      lobby [2 3]                signing in and waiting rooms, all checks or some
                      live [1 4]                 whole games over real connections, with crashes
                      situations [1]             every test situation, and the testing menu
                      tutorial [1]               the tutorial from the first lesson to the victory, and its texts
                      play tutorial [1180x820]   the same in a browser, by somebody who follows only the golden frame
                      ai [1 4]                   the connection to a service with AI bots, with a stand-in for it
                      local [1 3]                ./dev.sh local: the page and the saved games from one server
                      package [1 5]              builds the package, and checks it as local does, and that all is in it
  look <path> [name]  Take a screenshot of a page into tmp/look/. Needs ./dev.sh up
EOF
}

die() {
    echo "Error: $*" >&2
    exit 1
}

load_env() {
    [ -f .env ] || die ".env is missing. Run: ./dev.sh setup"
    set -a
    # shellcheck disable=SC1091
    . ./.env
    set +a
}

backend_run() { (cd backend && uv run --quiet "$@"); }
frontend_run() { (cd frontend && pnpm --silent "$@"); }

# exec: the process keeps its number, so `down` stops the program itself and not only this script.
start_backend() {
    cd backend
    exec .venv/bin/uvicorn --factory hexgame.api.app:create_app --port "$API_PORT" --reload --reload-dir src
}

start_frontend() {
    cd frontend
    [ "${1:-}" = "--lan" ] || exec node_modules/.bin/vite
    # Others get only the finished page. The development server would also show them files of this folder.
    exec node_modules/.bin/vite preview --outDir ../tmp/page --host 0.0.0.0 --port "$UI_PORT" --strictPort
}

# The addresses of this computer in its networks, for macOS and Linux
addresses() {
    { ifconfig 2>/dev/null || ip -4 addr; } | sed -nE 's/.*inet (addr:)?([0-9.]+).*/\2/p' | grep -v '^127\.' | sort -u
}

# The database runs in Docker. Any other PostgreSQL on the same port is fine too.
db_answers() { (exec 3<>"/dev/tcp/$POSTGRES_HOST/$POSTGRES_PORT") 2>/dev/null; }

start_db() {
    [ -z "${SQLITE_FILE:-}" ] || return 0 # a file: nothing has to run
    db_answers && return 0
    docker info >/dev/null 2>&1 || die "the database needs Docker, and Docker is not running. Start Docker Desktop"
    docker compose up --detach --wait db
}

migrate() { backend_run hexgame migrate 2>tmp/migrate.log || { cat tmp/migrate.log >&2; die "the tables could not be created"; }; }

answers() { curl -sf -o /dev/null "http://localhost:$1"; }

wait_for() {
    local _
    for _ in $(seq 1 30); do
        answers "$2" && return 0
        sleep 1
    done
    tail -20 "tmp/$1.log" >&2
    die "the $1 does not answer. Its messages are above and in tmp/$1.log"
}

up() {
    case "${1:-}" in
        "") ;;
        --lan) (cd frontend && node_modules/.bin/vite build --outDir ../tmp/page --emptyOutDir >../tmp/build.log 2>&1) ||
            { cat tmp/build.log >&2; die "the page could not be built"; } ;;
        *) die "unknown option $1. There is only --lan" ;;
    esac
    down
    start_db
    migrate
    backend_run hexgame dev-user
    ! answers "$API_PORT/healthz" || die "another program uses port $API_PORT. Change API_PORT in .env"
    ! answers "$UI_PORT/" || die "another program uses port $UI_PORT. Change UI_PORT in .env"
    (start_backend) >tmp/backend.log 2>&1 &
    echo $! >tmp/backend.pid
    (start_frontend "${1:-}") >tmp/frontend.log 2>&1 &
    echo $! >tmp/frontend.pid
    wait_for backend "$API_PORT/healthz"
    wait_for frontend "$UI_PORT/"
    echo "ready: http://localhost:$UI_PORT"
    [ "${1:-}" != "--lan" ] || addresses | sed "s|.*|in your network: http://&:$UI_PORT|"
}

# As the installed version runs. It needs no .env: the command chooses its database and settings itself.
local_game() {
    (cd frontend && node_modules/.bin/vite build --outDir ../tmp/page-local --emptyOutDir >../tmp/build.log 2>&1) ||
        { cat tmp/build.log >&2; die "the page could not be built"; }
    cd backend
    exec .venv/bin/hexgame local --page ../tmp/page-local --data ../tmp/local "$@"
}

# With PyInstaller, which only this needs. uv installs it the first time.
package() { PYTHONDONTWRITEBYTECODE=1 backend_run --group package python ../tools/package.py; }

down() {
    local name pid
    for name in backend frontend; do
        [ -f "tmp/$name.pid" ] || continue
        pid=$(cat "tmp/$name.pid")
        # Only stop the process if it is still ours: numbers are used again.
        if ps -o command= -p "$pid" 2>/dev/null | grep -qE 'uvicorn|vite'; then
            kill "$pid"
            while kill -0 "$pid" 2>/dev/null; do sleep 0.2; done
        fi
        rm "tmp/$name.pid"
    done
}

# Run one step quietly. Show its output only when it fails.
step() {
    local name=$1 out
    shift
    if out=$("$@" 2>&1); then
        echo "ok      $name"
    else
        echo "FAILED  $name"
        echo "$out"
        FAILED=1
    fi
}

write_types() {
    # With the test tools, whatever .env says: the browser needs their types too.
    TEST_TOOLS=true backend_run hexgame openapi >tmp/openapi.json
    frontend_run exec openapi-typescript ../tmp/openapi.json -o "$1" >/dev/null
}

types_are_current() {
    write_types ../tmp/openapi.ts
    diff "$TYPES" tmp/openapi.ts || die "the API types are old. Run: ./dev.sh gen-types"
}

proof() {
    case "${1:-}" in
        layers | names | pictures | shortcuts | translations) tool "check_$1" ;;
        foundation) tool check_foundation "${@:2}" ;;
        map) tool print_map "${@:2}" ;;
        random) tool random_games "${@:2}" ;;
        rules) tool check_rules ;;
        secrets) tool check_secrets "${@:2}" ;;
        bots) tool bot_games "${@:2}" ;;
        bot-examples) tool bot_examples ;;
        lobby) with_db lobby_play "${@:2}" ;;
        live) with_db live_play "${@:2}" ;;
        situations) with_db situation_play "${@:2}" ;;
        tutorial) with_db tutorial_play "${@:2}" ;;
        play) with_db screen_play "${@:2}" ;;
        ai) with_db ai_play "${@:2}" ;;
        database) with_db database_play "${@:2}" ;;
        local) tool local_play "${@:2}" ;; # SQLite always: it needs no database server
        package) package && tool package_play "${@:2}" ;;
        "" | -*) die "which proof? Run ./dev.sh for the list" ;;
        *) tool examples "$1" ;;
    esac
}

tool() {
    [ -f "tools/$1.py" ] || die "tools/$1.py does not exist yet"
    PYTHONDONTWRITEBYTECODE=1 backend_run python "../tools/$1.py" "${@:2}"
}

# These proofs start servers of their own, with empty databases that they delete again.
with_db() {
    load_env
    # Whatever .env says: PostgreSQL, and SQLite only with --sqlite.
    [ "${PROOF_DATABASE:-}" = sqlite ] || SQLITE_FILE='' start_db
    tool "$@"
}

# The database of .env has the newest tables. With `--sqlite`, a new file has them.
tables_are_current() {
    load_env
    if [ "${1:-}" = --sqlite ]; then
        rm -f tmp/tables.db tmp/tables.db-wal tmp/tables.db-shm
        export SQLITE_FILE="$PWD/tmp/tables.db"
    else
        export SQLITE_FILE=''
    fi
    start_db
    migrate
    backend_run hexgame migrate --check
}

check() {
    FAILED=0
    step "backend format" backend_run ruff format --check .
    step "backend lint" backend_run ruff check .
    step "backend types" backend_run mypy
    step "layers" proof layers
    step "shortcuts" proof shortcuts
    [ ! -f tools/check_foundation.py ] || step "foundation" proof foundation --boards 10
    [ ! -f tools/examples.py ] || step "examples" proof examples
    [ ! -f tools/random_games.py ] || step "random games" proof random --games 20
    [ ! -f tools/check_secrets.py ] || step "secrets" proof secrets --games 20
    [ ! -f tools/bot_games.py ] || step "bots" proof bots --games 16
    [ ! -f tools/bot_games.py ] || step "six bots" proof bots --games 8 --players 6
    [ ! -f tools/random_games.py ] || step "random games of six" proof random --games 8 --map long_shore --players 6
    if [ "${1:-}" = "--all" ]; then
        export PROOF_DATABASE='' # whatever the shell says
        step "tables" tables_are_current
        step "database" proof database
        step "lobby" proof lobby
        step "live games" proof live
        step "situations" proof situations
        step "tutorial" proof tutorial
        step "AI connection" proof ai
        step "local game" proof local
        step "package" proof package
        step "screen" proof play
        step "tutorial on the screen" proof play tutorial
        # On SQLite only what has the most to do with the database. Each other proof runs there with `proof --sqlite`.
        export PROOF_DATABASE=sqlite
        step "tables (SQLite)" tables_are_current --sqlite
        step "database (SQLite)" proof database
        step "lobby (SQLite)" proof lobby
        export PROOF_DATABASE=''
    fi
    if [ -f frontend/package.json ]; then
        step "names" proof names
        step "pictures" proof pictures
        step "translations" proof translations
        step "frontend format" frontend_run format:check
        step "frontend lint" frontend_run lint
        step "frontend types" frontend_run types
        step "API types" types_are_current
        [ "${1:-}" != "--all" ] || step "production build" frontend_run build
    else
        echo "skipped frontend: there is no frontend/package.json yet"
    fi
    [ "$FAILED" = 0 ] || die "the check found problems"
    echo "check: all green"
}

mkdir -p tmp
command=${1:-help}
[ $# -eq 0 ] || shift

case "$command" in
    setup)
        [ -f .env ] || cp example.env .env
        (cd backend && uv sync)
        [ ! -f frontend/package.json ] || (cd frontend && pnpm install)
        ;;
    up)
        load_env
        up "$@"
        ;;
    down) down ;;
    local) local_game "$@" ;;
    package) package ;;
    db)
        load_env
        if [ "${1:-}" = stop ]; then docker compose stop db; else SQLITE_FILE='' start_db; fi
        ;;
    backend)
        load_env
        start_db
        migrate
        backend_run hexgame dev-user
        start_backend
        ;;
    frontend)
        load_env
        start_frontend
        ;;
    hexgame)
        load_env
        backend_run hexgame "$@"
        ;;
    pnpm) (cd frontend && pnpm "$@") ;;
    gen-types) write_types "src/api/generated/openapi.ts" ;;
    lint)
        backend_run ruff check --fix .
        backend_run ruff format .
        frontend_run format
        frontend_run lint
        ;;
    check) check "$@" ;;
    proof)
        # --sqlite may stand anywhere. The proof itself must not get it: it would read it as the number of a check.
        for arg in "$@"; do
            shift
            if [ "$arg" = --sqlite ]; then export PROOF_DATABASE=sqlite; else set -- "$@" "$arg"; fi
        done
        proof "$@"
        ;;
    look)
        load_env
        frontend_run exec node scripts/look.mjs "$@"
        ;;
    help | -h | --help) usage ;;
    *)
        usage >&2
        die "unknown command '$command'"
        ;;
esac
