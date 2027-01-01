"""Profiles, signing in and out."""

from fastapi import APIRouter, Request, Response

from hexgame.api.deps import COOKIE, Db, Me, Shared
from hexgame.api.messages import (
    DeviceCodeIn,
    DeviceCodeOut,
    DeviceCodeState,
    NewEmail,
    NewProfile,
    PasswordChange,
    SignIn,
    UserOut,
)
from hexgame.db.tables import User
from hexgame.services import accounts

router = APIRouter(tags=["accounts"])


def _set_cookie(request: Request, response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=int(accounts.SESSION_LENGTH.total_seconds()),
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
    )


def _user(user: User, *, password_needed: bool) -> UserOut:
    return UserOut(id=user.id, nickname=user.nickname, email=user.email, password_needed=password_needed)


@router.post("/accounts", status_code=201)
async def register(body: NewProfile, request: Request, response: Response, db: Db, services: Shared) -> UserOut:
    with services.taken_emails.counting("EMAIL_TAKEN"):
        user, token = await accounts.register(
            db, body.nickname, body.email, body.password, request.headers.get("user-agent")
        )
    _set_cookie(request, response, token)
    return _user(user, password_needed=True)


@router.post("/session", status_code=201)
async def sign_in(body: SignIn, request: Request, response: Response, db: Db, services: Shared) -> UserOut:
    with services.wrong_passwords.counting("WRONG_LOGIN", accounts.email_key(body.email)):
        user, token = await accounts.sign_in(db, body.email, body.password, request.headers.get("user-agent"))
    _set_cookie(request, response, token)
    return _user(user, password_needed=True)


@router.delete("/session", status_code=204)
async def sign_out(request: Request, response: Response, db: Db) -> None:
    if token := request.cookies.get(COOKIE):
        await accounts.sign_out(db, token)
    response.delete_cookie(COOKIE, httponly=True, samesite="lax", secure=request.url.scheme == "https")


@router.get("/me")
async def me(request: Request, user: Me, db: Db) -> UserOut:
    return _user(user, password_needed=await accounts.password_needed(db, request.cookies[COOKIE]))


@router.put("/me/email")
async def add_email(body: NewEmail, request: Request, user: Me, db: Db, services: Shared) -> UserOut:
    """For a profile from before there were passwords."""
    with services.taken_emails.counting("EMAIL_TAKEN"):
        await accounts.add_email(db, user, body.email, body.password)
    return _user(user, password_needed=await accounts.password_needed(db, request.cookies[COOKIE]))


@router.put("/me/password", status_code=204)
async def change_password(body: PasswordChange, request: Request, user: Me, db: Db, services: Shared) -> None:
    with services.wrong_passwords.counting("WRONG_PASSWORD", user.email or ""):
        await accounts.change_password(db, user, request.cookies[COOKIE], body.current_password, body.new_password)


@router.post("/session/device-code", status_code=201)
async def create_device_code(user: Me) -> DeviceCodeOut:
    code, expires_at = accounts.create_device_code(user)
    return DeviceCodeOut(code=code, expires_at=expires_at, seconds_left=accounts.DEVICE_CODE_LENGTH.total_seconds())


@router.get("/session/device-code")
async def device_code_state(user: Me) -> DeviceCodeState:
    """So the page with the code sees when it has been used."""
    return DeviceCodeState(expires_at=accounts.device_code_end(user))


@router.delete("/session/device-code", status_code=204)
async def delete_device_code(user: Me) -> None:
    accounts.delete_device_code(user)


@router.post("/session/device")
async def use_device_code(
    body: DeviceCodeIn, request: Request, response: Response, db: Db, services: Shared
) -> UserOut:
    with services.wrong_codes.counting("INVALID_CODE"):
        user, token = await accounts.use_device_code(db, body.code, request.headers.get("user-agent"))
    _set_cookie(request, response, token)
    return _user(user, password_needed=False)
