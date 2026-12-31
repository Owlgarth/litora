"""The tutorial: a prepared game against two bots, and what the page explains in it."""

from fastapi import APIRouter

from hexgame.api.deps import Db, Me
from hexgame.api.games import game_out
from hexgame.api.messages import GameOut, LessonOut
from hexgame.services import tutorial

router = APIRouter(prefix="/tutorial", tags=["tutorial"])


@router.get("/lessons")
def lessons() -> list[LessonOut]:
    """They are the same in every tutorial."""
    return [LessonOut(name=one.name, seq=one.seq, command=one.command) for one in tutorial.script().lessons]


@router.post("/games", status_code=201)
async def create(user: Me, db: Db) -> GameOut:
    return game_out(*await tutorial.create(db, user), user, set())
