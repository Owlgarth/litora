"""The tables of the first playable version."""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

STATEMENTS = [
    """
CREATE TABLE users (
    id                      uuid PRIMARY KEY,
    nickname                text NOT NULL CHECK (char_length(nickname) BETWEEN 2 AND 24),
    locale                  text NOT NULL DEFAULT 'en',
    settings                jsonb NOT NULL DEFAULT '{}'::jsonb,
    device_code_hash        bytea UNIQUE,
    device_code_expires_at  timestamptz,
    created_at              timestamptz NOT NULL DEFAULT now(),
    last_seen_at            timestamptz NOT NULL DEFAULT now(),
    deleted_at              timestamptz,
    CHECK ((device_code_hash IS NULL) = (device_code_expires_at IS NULL))
);
    """,
    """
CREATE TABLE auth_sessions (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash    bytea NOT NULL UNIQUE,
    user_agent    text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_seen_at  timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    revoked_at    timestamptz
);
    """,
    """
CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);
    """,
    """
CREATE TABLE games (
    id                 uuid PRIMARY KEY,
    status             text NOT NULL CHECK (status IN ('lobby', 'in_progress', 'finished', 'abandoned')),
    invite_code        text UNIQUE,
    host_user_id       uuid NOT NULL REFERENCES users(id),
    player_count       smallint NOT NULL CHECK (player_count BETWEEN 3 AND 4),
    scenario_id        text NOT NULL,
    scenario_version   integer NOT NULL,
    scenario_def       jsonb NOT NULL,
    rules_config       jsonb NOT NULL,
    is_test            boolean NOT NULL DEFAULT false,
    timers             jsonb NOT NULL DEFAULT '{}'::jsonb,
    engine_version     text NOT NULL,
    rng_seed           bytea CHECK (octet_length(rng_seed) = 32),
    bot_seed           bigint,
    head_step          integer NOT NULL DEFAULT 0,
    head_seq           bigint  NOT NULL DEFAULT 0,
    head_state_hash    bytea,
    turn_deadline      timestamptz,
    decision_deadline  timestamptz,
    winner_seat        smallint CHECK (winner_seat BETWEEN 0 AND 3),
    created_at         timestamptz NOT NULL DEFAULT now(),
    started_at         timestamptz,
    updated_at         timestamptz NOT NULL DEFAULT now(),
    finished_at        timestamptz,
    CHECK (started_at IS NULL OR (rng_seed IS NOT NULL AND bot_seed IS NOT NULL AND head_state_hash IS NOT NULL)),
    CHECK (status NOT IN ('in_progress', 'finished') OR started_at IS NOT NULL)
);
    """,
    """
CREATE INDEX games_host_idx ON games (host_user_id);
    """,
    """
CREATE INDEX games_deadline_idx ON games (LEAST(turn_deadline, decision_deadline))
    WHERE status = 'in_progress' AND (turn_deadline IS NOT NULL OR decision_deadline IS NOT NULL);
    """,
    """
CREATE TABLE game_seats (
    game_id         uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat            smallint NOT NULL CHECK (seat BETWEEN 0 AND 3),
    controller      text NOT NULL CHECK (controller IN ('open', 'human', 'bot')),
    user_id         uuid REFERENCES users(id),
    bot_difficulty  text CHECK (bot_difficulty IN ('easy', 'medium', 'hard', 'ai')),
    display_name    text,
    color_key       text,
    joined_at       timestamptz,
    resigned_at     timestamptz,
    final_vp        smallint,
    final_rank      smallint,
    PRIMARY KEY (game_id, seat),
    CONSTRAINT game_seats_one_color UNIQUE (game_id, color_key) DEFERRABLE INITIALLY IMMEDIATE,
    CHECK ((controller = 'bot') = (bot_difficulty IS NOT NULL)),
    CHECK (controller <> 'human' OR (user_id IS NOT NULL AND resigned_at IS NULL)),
    CHECK (controller <> 'open' OR user_id IS NULL),
    CHECK (controller = 'open' OR (display_name IS NOT NULL AND color_key IS NOT NULL))
);
    """,
    """
CREATE INDEX game_seats_user_idx ON game_seats (user_id) WHERE user_id IS NOT NULL;
    """,
    """
CREATE UNIQUE INDEX game_seats_one_seat_per_user ON game_seats (game_id, user_id) WHERE user_id IS NOT NULL;
    """,
    """
CREATE TABLE moves (
    game_id           uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    step              integer NOT NULL CHECK (step >= 0),
    turn_no           integer NOT NULL,
    phase             text NOT NULL,
    active_seat       smallint,
    seat              smallint,
    actor_kind        text NOT NULL CHECK (actor_kind IN ('human', 'bot', 'afk_bot', 'timeout', 'system')),
    user_id           uuid REFERENCES users(id),
    command_kind      text NOT NULL,
    command           jsonb NOT NULL,
    decision_id       text,
    client_msg_id     uuid,
    seq_from          bigint NOT NULL,
    seq_to            bigint NOT NULL,
    state_hash_after  bytea NOT NULL,
    vp_after          smallint[] NOT NULL,
    actor_meta        jsonb,
    created_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (game_id, step),
    CHECK (seq_to >= seq_from)
);
    """,
    """
CREATE INDEX moves_turn_idx ON moves (game_id, turn_no, step);
    """,
    """
CREATE UNIQUE INDEX moves_idempotency_idx ON moves (game_id, seat, client_msg_id)
    WHERE client_msg_id IS NOT NULL;
    """,
    """
CREATE TABLE events (
    game_id         uuid NOT NULL,
    seq             bigint NOT NULL CHECK (seq >= 1),
    step            integer NOT NULL,
    type            text NOT NULL,
    type_version    smallint NOT NULL DEFAULT 1,
    payload         jsonb NOT NULL,
    visible_to      smallint[],
    public_payload  jsonb,
    PRIMARY KEY (game_id, seq),
    FOREIGN KEY (game_id, step) REFERENCES moves (game_id, step) ON DELETE CASCADE,
    CHECK ((visible_to IS NULL) = (public_payload IS NULL))
);
    """,
    """
CREATE INDEX events_step_idx ON events (game_id, step);
    """,
    """
CREATE TABLE snapshots (
    game_id         uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    step            integer NOT NULL,
    seq             bigint NOT NULL,
    reason          text NOT NULL CHECK (reason IN ('genesis', 'turn_end', 'interval', 'manual', 'migration')),
    engine_version  text NOT NULL,
    format_version  integer NOT NULL,
    codec           text NOT NULL DEFAULT 'zstd+json',
    state           bytea NOT NULL,
    state_hash      bytea NOT NULL,
    size_bytes      integer NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (game_id, step)
);
    """,
    """
CREATE TABLE rejected_commands (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    at_step     integer NOT NULL,
    seat        smallint,
    actor_kind  text NOT NULL,
    user_id     uuid,
    command     jsonb NOT NULL,
    error_code  text NOT NULL,
    rule_id     text,
    created_at  timestamptz NOT NULL DEFAULT now()
);
    """,
    """
CREATE INDEX rejected_created_idx ON rejected_commands (created_at);
    """,
    """
CREATE FUNCTION forbid_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% on % is not allowed (append-only log)', TG_OP, TG_TABLE_NAME;
END $$;
    """,
    """
CREATE TRIGGER moves_no_update     BEFORE UPDATE ON moves     FOR EACH ROW EXECUTE FUNCTION forbid_update();
    """,
    """
CREATE TRIGGER events_no_update    BEFORE UPDATE ON events    FOR EACH ROW EXECUTE FUNCTION forbid_update();
    """,
    """
CREATE TRIGGER snapshots_no_update BEFORE UPDATE ON snapshots FOR EACH ROW EXECUTE FUNCTION forbid_update();
    """,
    """
CREATE FUNCTION protect_started_game() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.started_at IS NOT NULL AND current_setting('hexgame.allow_purge', true) IS DISTINCT FROM 'on' THEN
        RAISE EXCEPTION 'game % has started and can only be deleted by a maintenance purge', OLD.id;
    END IF;
    RETURN OLD;
END $$;
    """,
    """
CREATE TRIGGER games_protect_started BEFORE DELETE ON games FOR EACH ROW EXECUTE FUNCTION protect_started_game();
    """,
]

TABLES = ("rejected_commands", "snapshots", "events", "moves", "game_seats", "games", "auth_sessions", "users")


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in TABLES:
        op.execute(f"DROP TABLE {table}")
    op.execute("DROP FUNCTION forbid_update")
    op.execute("DROP FUNCTION protect_started_game")
