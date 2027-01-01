"""Things to tell somebody that have no table of their own, such as an accepted friend request."""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

NOW = "(strftime('%Y-%m-%d %H:%M:%f', 'now') || '000')"

STATEMENTS = [
    f"""
CREATE TABLE notifications (
    id            char(32) NOT NULL PRIMARY KEY,
    user_id       char(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind          text NOT NULL,
    from_user_id  char(32) REFERENCES users(id) ON DELETE CASCADE,
    created_at    datetime NOT NULL DEFAULT {NOW}
)
    """,
    "CREATE INDEX notifications_user_idx ON notifications (user_id)",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE notifications")
