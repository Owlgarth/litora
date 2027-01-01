"""Profiles with an email and a password, friends, and invitations to a waiting room."""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

NOW = "(strftime('%Y-%m-%d %H:%M:%f', 'now') || '000')"

STATEMENTS = [
    # Who signed in with only a nickname before has neither of the two yet.
    "ALTER TABLE users ADD COLUMN email text",
    "ALTER TABLE users ADD COLUMN password_hash text CHECK ((email IS NULL) = (password_hash IS NULL))",
    "CREATE UNIQUE INDEX users_email_idx ON users (email)",  # SQLite cannot add a column that is UNIQUE
    "ALTER TABLE auth_sessions ADD COLUMN by_code boolean NOT NULL DEFAULT 0",
    f"""
CREATE TABLE friendships (
    requester_id  char(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id  char(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    datetime NOT NULL DEFAULT {NOW},
    accepted_at   datetime,
    PRIMARY KEY (requester_id, addressee_id),
    CHECK (requester_id <> addressee_id)
)
    """,
    # Only one request between two people, whoever asked. min() and max() are LEAST and GREATEST of PostgreSQL here.
    """
CREATE UNIQUE INDEX friendships_pair_idx ON friendships
    (min(requester_id, addressee_id), max(requester_id, addressee_id))
    """,
    "CREATE INDEX friendships_addressee_idx ON friendships (addressee_id)",
    f"""
CREATE TABLE invites (
    game_id       char(32) NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    to_user_id    char(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_user_id  char(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    datetime NOT NULL DEFAULT {NOW},
    declined_at   datetime,
    PRIMARY KEY (game_id, to_user_id)
)
    """,
    "CREATE INDEX invites_to_idx ON invites (to_user_id)",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TABLE invites")
    op.execute("DROP TABLE friendships")
    op.execute("DROP INDEX users_email_idx")
    op.execute("ALTER TABLE auth_sessions DROP COLUMN by_code")
    op.execute("ALTER TABLE users DROP COLUMN password_hash")  # first: its condition names the email
    op.execute("ALTER TABLE users DROP COLUMN email")
