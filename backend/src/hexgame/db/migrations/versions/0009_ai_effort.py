"""The host chooses for every AI bot how hard it thinks. AI bots of older games get the middle."""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

STATEMENTS = [
    "ALTER TABLE game_seats ADD COLUMN bot_effort text CHECK (bot_effort IN ('low', 'medium', 'high', 'max'))",
    "UPDATE game_seats SET bot_effort = 'medium' WHERE bot_difficulty = 'ai'",
    "ALTER TABLE game_seats ADD CHECK ((bot_effort IS NOT NULL) = (bot_difficulty IS NOT DISTINCT FROM 'ai'))",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("ALTER TABLE game_seats DROP COLUMN bot_effort")
