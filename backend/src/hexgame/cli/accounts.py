"""Profiles from the terminal: a way back for somebody who has no signed-in device any more, and a ready profile
for development."""

from sqlalchemy import and_, select

from hexgame.db.database import Database
from hexgame.db.tables import User
from hexgame.services import accounts
from hexgame.services.errors import ServiceError
from hexgame.settings import get_settings

# The same in every database that ./dev.sh starts, so that nobody has to make a profile for each test. It is no secret:
# it is made only with the test tools, which a real server does not have.
DEV_NICKNAME, DEV_EMAIL, DEV_PASSWORD = "Dev", "dev@litora.local", "litora-dev"


async def dev_user() -> int:
    """Make the profile for development if it is not there. Without the test tools, nothing happens."""
    settings = get_settings()
    if not settings.test_tools:
        return 0
    db = Database(settings.database_url)
    try:
        async with db.transaction() as session:
            if not await session.scalar(select(User.id).where(User.email == DEV_EMAIL)):
                await accounts.register(session, DEV_NICKNAME, DEV_EMAIL, DEV_PASSWORD, None)
    except ServiceError as problem:  # somebody has made a profile of this name by hand
        print(f"no test profile: {problem.code}")
        return 0
    finally:
        await db.close()
    print(f"test profile: {DEV_EMAIL}, password {DEV_PASSWORD}")
    return 0


async def device_code(who: str) -> int:
    """The person is named by email or by nickname."""
    db = Database(get_settings().database_url)
    try:
        async with db.transaction() as session:
            by_email = and_(User.email == accounts.email_key(who), User.deleted_at.is_(None))
            user = await session.scalar(select(User).where(by_email))
            user = user or await session.scalar(select(User).where(accounts.named(who)))
            if user is None:
                print(f"there is nobody called {who}")
                return 1
            code, expires_at = accounts.create_device_code(user, accounts.SERVER_CODE_LENGTH)
    finally:
        await db.close()
    print(f"{code[:4]}-{code[4:]}  for {user.nickname}, until {expires_at:%H:%M} UTC. It works once.")
    return 0
