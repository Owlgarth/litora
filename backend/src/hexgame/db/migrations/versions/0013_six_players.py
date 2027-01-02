"""Up to six players. Before, a game had at most four."""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def _allow(players: int) -> None:
    for table, column, lowest, highest in (
        ("games", "player_count", 3, players),
        ("games", "winner_seat", 0, players - 1),
        ("game_seats", "seat", 0, players - 1),
    ):
        name = f"{table}_{column}_check"
        op.execute(f"ALTER TABLE {table} DROP CONSTRAINT {name}")
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({column} BETWEEN {lowest} AND {highest})")


def upgrade() -> None:
    _allow(6)


def downgrade() -> None:
    _allow(4)
