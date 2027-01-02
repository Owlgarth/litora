"""Up to six players. Before, a game had at most four."""

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def _build_again(table: str, changes: dict[str, str]) -> None:
    """SQLite cannot change a condition. So the table is built again with the new ones, and everything in it is copied.

    What points to the table stays, because the steps run without the foreign keys (env.py).
    """
    saved = op.get_bind().exec_driver_sql(
        "SELECT type, sql FROM sqlite_master WHERE tbl_name = ? AND sql IS NOT NULL", (table,)
    )
    parts = [(kind, sql) for kind, sql in saved]
    (create,) = (sql for kind, sql in parts if kind == "table")
    _, columns = create.split("(", 1)  # without the name, which SQLite writes in quotes after a table was renamed
    create = f"CREATE TABLE {table}_new ({columns}"
    for old, new in changes.items():
        if create.count(old) != 1:
            raise RuntimeError(f"{table}: '{old}' is there {create.count(old)} times instead of once")
        create = create.replace(old, new)
    run = op.get_bind().exec_driver_sql
    run(create)
    run(f"INSERT INTO {table}_new SELECT * FROM {table}")
    run(f"DROP TABLE {table}")
    run(f"ALTER TABLE {table}_new RENAME TO {table}")
    for kind, sql in parts:
        if kind != "table":  # indexes and triggers went away with the old table
            run(sql)


def _allow(before: int, after: int) -> None:
    _build_again(
        "games",
        {
            f"player_count BETWEEN 3 AND {before}": f"player_count BETWEEN 3 AND {after}",
            f"winner_seat BETWEEN 0 AND {before - 1}": f"winner_seat BETWEEN 0 AND {after - 1}",
        },
    )
    _build_again("game_seats", {f"(seat BETWEEN 0 AND {before - 1}": f"(seat BETWEEN 0 AND {after - 1}"})


def upgrade() -> None:
    _allow(4, 6)


def downgrade() -> None:
    _allow(6, 4)
