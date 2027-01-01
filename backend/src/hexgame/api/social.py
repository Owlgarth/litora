"""Friends, invitations and the games that somebody has played."""

from dataclasses import asdict
from uuid import UUID

from fastapi import APIRouter

from hexgame.api.deps import Db, Me, Shared
from hexgame.api.messages import (
    AskByName,
    AskedOut,
    AskFriend,
    InviteOut,
    NoticeOut,
    PersonOut,
    PlayedOut,
    RequestOut,
    SocialOut,
)
from hexgame.services import friends, history, invites, notices

router = APIRouter(tags=["social"])


@router.get("/social")
async def social(user: Me, db: Db) -> SocialOut:
    """The page asks for this every few seconds, so that requests and invitations appear on their own."""
    circle = await friends.circle(db, user)
    return SocialOut(
        friends=[PersonOut.model_validate(asdict(one)) for one in circle.friends],
        requests=[RequestOut.model_validate(asdict(one)) for one in circle.requests],
        sent=circle.sent,
        invites=[InviteOut.model_validate(asdict(one)) for one in await invites.incoming(db, user)],
        notices=[NoticeOut.model_validate(asdict(one)) for one in await notices.waiting(db, user)],
    )


@router.post("/friends", status_code=204)
async def ask(body: AskFriend, user: Me, db: Db) -> None:
    await friends.ask(db, user, body.user_id)


@router.post("/friends/by-name")
async def ask_by_name(body: AskByName, user: Me, db: Db, services: Shared) -> AskedOut:
    services.name_requests.take(str(user.id))
    other, are_friends = await friends.ask_by_name(db, user, body.nickname)
    return AskedOut(user_id=other.user_id, nickname=other.nickname, friends=are_friends)


@router.put("/friends/{user_id}", status_code=204)
async def accept(user_id: UUID, user: Me, db: Db) -> None:
    await friends.accept(db, user, user_id)


@router.delete("/friends/{user_id}", status_code=204)
async def remove(user_id: UUID, user: Me, db: Db) -> None:
    await friends.remove(db, user, user_id)


@router.delete("/notifications/{notice_id}", status_code=204)
async def dismiss(notice_id: UUID, user: Me, db: Db) -> None:
    await notices.dismiss(db, user, notice_id)


@router.get("/history")
async def played(user: Me, db: Db) -> list[PlayedOut]:
    return [PlayedOut.model_validate(asdict(game)) for game in await history.played(db, user)]
