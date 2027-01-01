"""The host chooses for every AI bot how hard it thinks.

PostgreSQL also gives the AI bots of older games the middle. SQLite came after this step, so no file has any.
"""

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # SQLite cannot add a condition later. It can name other columns in the condition of a new one.
    op.execute(
        "ALTER TABLE game_seats ADD COLUMN bot_effort text CHECK (bot_effort IN ('low', 'medium', 'high', 'max'))"
        " CHECK ((bot_effort IS NOT NULL) = (bot_difficulty IS 'ai'))"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE game_seats DROP COLUMN bot_effort")
