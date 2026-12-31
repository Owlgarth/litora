"""Bots of a service of its own have the level "ai". Older databases may have another word for it."""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

STATEMENTS = [
    "ALTER TABLE game_seats DROP CONSTRAINT game_seats_bot_difficulty_check",
    "UPDATE game_seats SET bot_difficulty = 'ai' WHERE bot_difficulty NOT IN ('easy', 'medium', 'hard')",
    "ALTER TABLE game_seats ADD CHECK (bot_difficulty IN ('easy', 'medium', 'hard', 'ai'))",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    """Nothing: the word stays right."""
