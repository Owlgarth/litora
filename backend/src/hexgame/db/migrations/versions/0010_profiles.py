"""Profiles with an email and a password, friends, and invitations to a waiting room."""

from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

STATEMENTS = [
    # Who signed in with only a nickname before has neither of the two yet.
    "ALTER TABLE users ADD COLUMN email text UNIQUE, ADD COLUMN password_hash text",
    "ALTER TABLE users ADD CHECK ((email IS NULL) = (password_hash IS NULL))",
    "ALTER TABLE auth_sessions ADD COLUMN by_code boolean NOT NULL DEFAULT false",
    """
CREATE TABLE friendships (
    requester_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    accepted_at   timestamptz,
    PRIMARY KEY (requester_id, addressee_id),
    CHECK (requester_id <> addressee_id)
)
    """,
    # Only one request between two people, whoever asked.
    """
CREATE UNIQUE INDEX friendships_pair_idx ON friendships
    (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))
    """,
    "CREATE INDEX friendships_addressee_idx ON friendships (addressee_id)",
    """
CREATE TABLE invites (
    game_id       uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    to_user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    declined_at   timestamptz,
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
    op.execute("ALTER TABLE auth_sessions DROP COLUMN by_code")
    op.execute("ALTER TABLE users DROP COLUMN email, DROP COLUMN password_hash")
