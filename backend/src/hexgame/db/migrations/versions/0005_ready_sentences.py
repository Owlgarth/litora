"""A ready sentence is saved by its name, so that everybody reads it in their own language."""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE table_messages ADD COLUMN ready text")
    op.execute("ALTER TABLE table_messages ALTER COLUMN text DROP NOT NULL")
    op.execute(
        "ALTER TABLE table_messages ADD CONSTRAINT table_messages_text_or_ready CHECK (num_nonnulls(text, ready) = 1)"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE table_messages DROP CONSTRAINT table_messages_text_or_ready")
    op.execute("UPDATE table_messages SET text = ready WHERE text IS NULL")
    op.execute("ALTER TABLE table_messages ALTER COLUMN text SET NOT NULL")
    op.execute("ALTER TABLE table_messages DROP COLUMN ready")
