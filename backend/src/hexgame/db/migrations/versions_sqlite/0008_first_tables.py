"""The tables for SQLite, as they are after step 0008 of PostgreSQL, with the same rules and guards.

From here on, every step in versions/ has a step with the same number here.
"""

from alembic import op

revision = "0008"
down_revision = None
branch_labels = None
depends_on = None

# The time in UTC, written like the times that the server writes. CURRENT_TIMESTAMP only counts whole seconds.
NOW = "(strftime('%Y-%m-%d %H:%M:%f', 'now') || '000')"

# The names of the types are the ones that SQLAlchemy uses, so that `hexgame migrate --check` can compare them.
# SQLite allows NULL in a primary key unless it says NOT NULL.
STATEMENTS = [
    f"""
CREATE TABLE users (
    id                      char(32) NOT NULL PRIMARY KEY,
    nickname                text NOT NULL CHECK (length(nickname) BETWEEN 2 AND 24),
    locale                  text NOT NULL DEFAULT 'en',
    settings                json NOT NULL DEFAULT '{{}}',
    device_code_hash        blob UNIQUE,
    device_code_expires_at  datetime,
    created_at              datetime NOT NULL DEFAULT {NOW},
    last_seen_at            datetime NOT NULL DEFAULT {NOW},
    deleted_at              datetime,
    CHECK ((device_code_hash IS NULL) = (device_code_expires_at IS NULL))
);
    """,
    f"""
CREATE TABLE auth_sessions (
    id            char(32) NOT NULL PRIMARY KEY,
    user_id       char(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash    blob NOT NULL UNIQUE,
    user_agent    text,
    created_at    datetime NOT NULL DEFAULT {NOW},
    last_seen_at  datetime NOT NULL DEFAULT {NOW},
    expires_at    datetime NOT NULL,
    revoked_at    datetime
);
    """,
    "CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id)",
    f"""
CREATE TABLE games (
    id                 char(32) NOT NULL PRIMARY KEY,
    status             text NOT NULL CHECK (status IN ('lobby', 'in_progress', 'finished', 'abandoned')),
    invite_code        text UNIQUE,
    host_user_id       char(32) NOT NULL REFERENCES users(id),
    player_count       smallint NOT NULL CHECK (player_count BETWEEN 3 AND 4),
    scenario_id        text NOT NULL,
    scenario_version   integer NOT NULL,
    scenario_def       json NOT NULL,
    rules_config       json NOT NULL,
    is_test            boolean NOT NULL DEFAULT 0,
    timers             json NOT NULL DEFAULT '{{}}',
    bot_options        json NOT NULL DEFAULT '{{}}',
    language           text NOT NULL DEFAULT 'en',
    engine_version     text NOT NULL,
    rng_seed           blob CHECK (length(rng_seed) = 32),
    bot_seed           bigint,
    head_step          integer NOT NULL DEFAULT 0,
    head_seq           bigint NOT NULL DEFAULT 0,
    head_state_hash    blob,
    turn_deadline      datetime,
    decision_deadline  datetime,
    winner_seat        smallint CHECK (winner_seat BETWEEN 0 AND 3),
    created_at         datetime NOT NULL DEFAULT {NOW},
    started_at         datetime,
    updated_at         datetime NOT NULL DEFAULT {NOW},
    finished_at        datetime,
    CHECK (started_at IS NULL OR (rng_seed IS NOT NULL AND bot_seed IS NOT NULL AND head_state_hash IS NOT NULL)),
    CHECK (status NOT IN ('in_progress', 'finished') OR started_at IS NOT NULL)
);
    """,
    "CREATE INDEX games_host_idx ON games (host_user_id)",
    # min() of SQLite is empty when one of the two is, and LEAST of PostgreSQL is not. So coalesce does the rest.
    """
CREATE INDEX games_deadline_idx
    ON games (coalesce(min(turn_deadline, decision_deadline), turn_deadline, decision_deadline))
    WHERE status = 'in_progress' AND (turn_deadline IS NOT NULL OR decision_deadline IS NOT NULL)
    """,
    """
CREATE TABLE game_seats (
    game_id         char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat            smallint NOT NULL CHECK (seat BETWEEN 0 AND 3),
    controller      text NOT NULL CHECK (controller IN ('open', 'human', 'bot')),
    user_id         char(32) REFERENCES users(id),
    bot_difficulty  text CHECK (bot_difficulty IN ('easy', 'medium', 'hard', 'ai')),
    display_name    text,
    color_key       text,
    joined_at       datetime,
    resigned_at     datetime,
    final_vp        smallint,
    final_rank      smallint,
    PRIMARY KEY (game_id, seat),
    CONSTRAINT game_seats_one_color UNIQUE (game_id, color_key),
    CHECK ((controller = 'bot') = (bot_difficulty IS NOT NULL)),
    CHECK (controller <> 'human' OR (user_id IS NOT NULL AND resigned_at IS NULL)),
    CHECK (controller <> 'open' OR user_id IS NULL),
    CHECK (controller = 'open' OR (display_name IS NOT NULL AND color_key IS NOT NULL))
);
    """,
    "CREATE INDEX game_seats_user_idx ON game_seats (user_id) WHERE user_id IS NOT NULL",
    "CREATE UNIQUE INDEX game_seats_one_seat_per_user ON game_seats (game_id, user_id) WHERE user_id IS NOT NULL",
    f"""
CREATE TABLE moves (
    game_id           char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    step              integer NOT NULL CHECK (step >= 0),
    turn_no           integer NOT NULL,
    phase             text NOT NULL,
    active_seat       smallint,
    seat              smallint,
    actor_kind        text NOT NULL CHECK (actor_kind IN ('human', 'bot', 'afk_bot', 'timeout', 'system')),
    user_id           char(32) REFERENCES users(id),
    command_kind      text NOT NULL,
    command           json NOT NULL,
    decision_id       text,
    client_msg_id     char(32),
    seq_from          bigint NOT NULL,
    seq_to            bigint NOT NULL,
    state_hash_after  blob NOT NULL,
    vp_after          json NOT NULL,
    actor_meta        json,
    created_at        datetime NOT NULL DEFAULT {NOW},
    PRIMARY KEY (game_id, step),
    CHECK (seq_to >= seq_from)
);
    """,
    "CREATE INDEX moves_turn_idx ON moves (game_id, turn_no, step)",
    """
CREATE UNIQUE INDEX moves_idempotency_idx ON moves (game_id, seat, client_msg_id)
    WHERE client_msg_id IS NOT NULL
    """,
    """
CREATE TABLE events (
    game_id         char(32) NOT NULL,
    seq             bigint NOT NULL CHECK (seq >= 1),
    step            integer NOT NULL,
    type            text NOT NULL,
    type_version    smallint NOT NULL DEFAULT 1,
    payload         json NOT NULL,
    visible_to      json,
    public_payload  json,
    PRIMARY KEY (game_id, seq),
    FOREIGN KEY (game_id, step) REFERENCES moves (game_id, step) ON DELETE CASCADE,
    CHECK ((visible_to IS NULL) = (public_payload IS NULL))
);
    """,
    "CREATE INDEX events_step_idx ON events (game_id, step)",
    f"""
CREATE TABLE snapshots (
    game_id         char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    step            integer NOT NULL,
    seq             bigint NOT NULL,
    reason          text NOT NULL CHECK (reason IN ('genesis', 'turn_end', 'interval', 'manual', 'migration')),
    engine_version  text NOT NULL,
    format_version  integer NOT NULL,
    codec           text NOT NULL DEFAULT 'zstd+json',
    state           blob NOT NULL,
    state_hash      blob NOT NULL,
    size_bytes      integer NOT NULL,
    created_at      datetime NOT NULL DEFAULT {NOW},
    PRIMARY KEY (game_id, step)
);
    """,
    # AUTOINCREMENT: a number is never given twice, also after its row is deleted.
    f"""
CREATE TABLE rejected_commands (
    id          integer PRIMARY KEY AUTOINCREMENT,
    game_id     char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    at_step     integer NOT NULL,
    seat        smallint,
    actor_kind  text NOT NULL,
    user_id     char(32),
    command     json NOT NULL,
    error_code  text NOT NULL,
    rule_id     text,
    created_at  datetime NOT NULL DEFAULT {NOW}
);
    """,
    "CREATE INDEX rejected_created_idx ON rejected_commands (created_at)",
    f"""
CREATE TABLE table_messages (
    id          integer PRIMARY KEY AUTOINCREMENT,
    game_id     char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat        smallint NOT NULL,
    to_seat     smallint,
    at_seq      bigint NOT NULL,
    text        text CHECK (length(text) BETWEEN 1 AND 300),
    ready       text,
    created_at  datetime NOT NULL DEFAULT {NOW},
    CONSTRAINT table_messages_text_or_ready CHECK ((text IS NOT NULL) + (ready IS NOT NULL) = 1)
);
    """,
    "CREATE INDEX table_messages_game_idx ON table_messages (game_id, id)",
    f"""
CREATE TABLE table_reactions (
    game_id     char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat        smallint NOT NULL,
    target      text NOT NULL CHECK (target IN ('event', 'message')),
    target_id   bigint NOT NULL,
    emoji       text NOT NULL,
    at_seq      bigint NOT NULL,
    created_at  datetime NOT NULL DEFAULT {NOW},
    PRIMARY KEY (game_id, seat, target, target_id)
);
    """,
    f"""
CREATE TABLE lobby_messages (
    id          integer PRIMARY KEY AUTOINCREMENT,
    game_id     char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id     char(32) NOT NULL REFERENCES users(id),
    text        text NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
    created_at  datetime NOT NULL DEFAULT {NOW}
);
    """,
    "CREATE INDEX lobby_messages_game_idx ON lobby_messages (game_id, id)",
    # The guards: the log is append-only, and a started game stays. PostgreSQL has an exception for a maintenance purge,
    # which nothing uses. SQLite has no such switch: a purge would have to drop the trigger and create it again.
    *(
        f"""
CREATE TRIGGER {table}_no_update BEFORE UPDATE ON {table}
BEGIN
    SELECT RAISE(ABORT, 'UPDATE on {table} is not allowed (append-only log)');
END
        """
        for table in ("moves", "events", "snapshots")
    ),
    """
CREATE TRIGGER games_protect_started BEFORE DELETE ON games WHEN OLD.started_at IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'the game has started and cannot be deleted');
END
    """,
]

TABLES = (
    "lobby_messages",
    "table_reactions",
    "table_messages",
    "rejected_commands",
    "snapshots",
    "events",
    "moves",
    "game_seats",
    "games",
    "auth_sessions",
    "users",
)


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"DROP TABLE {table}")
