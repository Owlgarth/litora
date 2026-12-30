"""What people say at the table, and their reactions."""

from alembic import op

revision = "0004"
down_revision = "0002"
branch_labels = None
depends_on = None

STATEMENTS = [
    """
CREATE TABLE table_messages (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat        smallint NOT NULL,
    to_seat     smallint,
    at_seq      bigint NOT NULL,
    text        text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
    created_at  timestamptz NOT NULL DEFAULT now()
);
    """,
    """
CREATE INDEX table_messages_game_idx ON table_messages (game_id, id);
    """,
    """
CREATE TABLE table_reactions (
    game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat        smallint NOT NULL,
    target      text NOT NULL CHECK (target IN ('event', 'message')),
    target_id   bigint NOT NULL,
    emoji       text NOT NULL,
    at_seq      bigint NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (game_id, seat, target, target_id)
);
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE table_reactions")
    op.execute("DROP TABLE table_messages")
