"""A way back for somebody who has no signed-in device any more."""

from sqlalchemy import and_, select

from hexgame.db.database import Database
from hexgame.db.tables import User
from hexgame.services import accounts
from hexgame.settings import get_settings


async def device_code(who: str) -> int:
    """The person is named by login or by nickname. A login goes first."""
    db = Database(get_settings().database_url)
    try:
        async with db.transaction() as session:
            by_login = and_(User.login == accounts.login_key(who), User.deleted_at.is_(None))
            user = await session.scalar(select(User).where(by_login))
            user = user or await session.scalar(select(User).where(accounts.named(who)))
            if user is None:
                print(f"there is nobody called {who}")
                return 1
            code, expires_at = accounts.create_device_code(user, accounts.SERVER_CODE_LENGTH)
    finally:
        await db.close()
    print(f"{code[:4]}-{code[4:]}  for {user.nickname}, until {expires_at:%H:%M} UTC. It works once.")
    return 0
