"""Signing in and out."""

from fastapi import APIRouter, Request, Response

from hexgame.api.deps import COOKIE, Db, Me, Shared
from hexgame.api.messages import DeviceCodeIn, DeviceCodeOut, SignIn, UserOut
from hexgame.db.tables import User
from hexgame.services import accounts
from hexgame.services.errors import ServiceError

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


def _user(user: User) -> UserOut:
    return UserOut(id=user.id, nickname=user.nickname)


@router.post("/session", status_code=201)
async def sign_in(body: SignIn, request: Request, response: Response, db: Db) -> UserOut:
    user, token = await accounts.sign_in(db, body.nickname, request.headers.get("user-agent"))
    _set_cookie(request, response, token)
    return _user(user)


@router.delete("/session", status_code=204)
async def sign_out(request: Request, response: Response, db: Db) -> None:
    if token := request.cookies.get(COOKIE):
        await accounts.sign_out(db, token)
    response.delete_cookie(COOKIE, httponly=True, samesite="lax", secure=request.url.scheme == "https")


@router.get("/me")
async def me(user: Me) -> UserOut:
    return _user(user)


@router.post("/session/device-code", status_code=201)
async def create_device_code(user: Me) -> DeviceCodeOut:
    code, expires_at = accounts.create_device_code(user)
    return DeviceCodeOut(code=code, expires_at=expires_at)


@router.post("/session/device")
async def use_device_code(
    body: DeviceCodeIn, request: Request, response: Response, db: Db, services: Shared
) -> UserOut:
    services.wrong_codes.check()
    try:
        user, token = await accounts.use_device_code(db, body.code, request.headers.get("user-agent"))
    except ServiceError:
        services.wrong_codes.add()
        raise
    _set_cookie(request, response, token)
    return _user(user)
