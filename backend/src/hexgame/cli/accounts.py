"""A way back for somebody who has no signed-in device any more."""

from sqlalchemy import func, or_, select

from hexgame.db.database import Database
from hexgame.db.tables import User
from hexgame.services import accounts
from hexgame.settings import get_settings


async def device_code(who: str) -> int:
    """With several people of one name, it lists them, so that the login can be used."""
    db = Database(get_settings().database_url)
    try:
        async with db.transaction() as session:
            wanted = or_(User.login == accounts.login_key(who), func.lower(User.nickname) == who.strip().lower())
            users = list(await session.scalars(select(User).where(wanted, User.deleted_at.is_(None))))
            # A login names one person, even if others have it as their nickname.
            users = [user for user in users if user.login == accounts.login_key(who)] or users
            if len(users) != 1:
                for user in users:
                    seen = f"{user.last_seen_at:%Y-%m-%d}"
                    print(f"{user.nickname}  login: {user.login or '-'}  last seen: {seen}")
                print("say the login" if users else f"there is nobody called {who}")
                return 1
            code, expires_at = accounts.create_device_code(users[0], accounts.SERVER_CODE_LENGTH)
    finally:
        await db.close()
    print(f"{code[:4]}-{code[4:]}  for {users[0].nickname}, until {expires_at:%H:%M} UTC. It works once.")
    return 0
