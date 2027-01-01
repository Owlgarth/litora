"""Each nickname is used once, capital letters make no difference: friends find each other by it.

PostgreSQL first renames repeated nicknames. SQLite came after this step, so no file has any.
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # lower() is the one of database.py: the one of SQLite only knows the letters of English.
    op.execute("CREATE UNIQUE INDEX users_nickname_idx ON users (lower(nickname)) WHERE deleted_at IS NULL")


def downgrade() -> None:
    op.execute("DROP INDEX users_nickname_idx")
