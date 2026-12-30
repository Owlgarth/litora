"""The language of the host when the game starts."""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE games ADD COLUMN language text NOT NULL DEFAULT 'en'")


def downgrade() -> None:
    op.execute("ALTER TABLE games DROP COLUMN language")
