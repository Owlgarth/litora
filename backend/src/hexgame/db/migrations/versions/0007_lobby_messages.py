"""What people write to each other in a waiting room."""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

STATEMENTS = [
    # It belongs to the person and not to a seat: in a waiting room, people change seats, leave and come back.
    """
CREATE TABLE lobby_messages (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES users(id),
    text        text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
    created_at  timestamptz NOT NULL DEFAULT now()
);
    """,
    """
CREATE INDEX lobby_messages_game_idx ON lobby_messages (game_id, id);
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE lobby_messages")
