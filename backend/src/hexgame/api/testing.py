"""Prepared positions for testing. These paths exist only with TEST_TOOLS=true."""

from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel

from hexgame.api.deps import Db, Me, Shared
from hexgame.api.games import game_out
from hexgame.api.messages import GameOut, Strict
from hexgame.engine.testkit.situations import ALL, GROUPS
from hexgame.engine.words import Json
from hexgame.services import testing

router = APIRouter(prefix="/test", tags=["testing"])


class SituationOut(BaseModel):
    name: str
    group: str
    group_name: str
    shows: str
    check: str


class TestGame(Strict):
    situation: str


class TestChange(Strict):
    change: str
    data: Json


@router.get("/situations")
def situations() -> list[SituationOut]:
    names = dict(GROUPS)
    return [
        SituationOut(
            name=entry.name, group=entry.group, group_name=names[entry.group], shows=entry.shows, check=entry.check
        )
        for entry in ALL.values()
    ]


@router.post("/games", status_code=201)
async def create(body: TestGame, user: Me, db: Db) -> GameOut:
    return game_out(*await testing.create(db, user, body.situation), user, set())


@router.post("/games/{game_id}/changes", status_code=204)
async def change(game_id: UUID, body: TestChange, user: Me, db: Db, services: Shared) -> None:
    await db.commit()  # the game saves its own changes
    game = await services.games.get(game_id)
    await game.test_change(user.id, body.change, body.data)
