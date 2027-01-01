"""Each nickname is used once, capital letters make no difference: friends find each other by it."""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

LONGEST = 24


def upgrade() -> None:
    connection = op.get_bind()
    # Of several with one name, the one who was here last keeps it. The others get a number.
    rows = connection.execute(
        sa.text(
            "SELECT id, nickname, lower(nickname) AS key FROM users WHERE deleted_at IS NULL "
            "ORDER BY last_seen_at DESC, created_at DESC, id"
        )
    ).all()
    taken = {row.key for row in rows}
    kept: set[str] = set()
    for row in rows:
        if row.key not in kept:
            kept.add(row.key)
            continue
        number = 2
        while True:
            end = f" {number}"
            name = row.nickname[: LONGEST - len(end)].rstrip() + end
            if name.lower() not in taken:
                break
            number += 1
        taken.add(name.lower())
        connection.execute(sa.text("UPDATE users SET nickname = :name WHERE id = :id"), {"name": name, "id": row.id})
    op.execute("CREATE UNIQUE INDEX users_nickname_idx ON users (lower(nickname)) WHERE deleted_at IS NULL")


def downgrade() -> None:
    op.execute("DROP INDEX users_nickname_idx")
