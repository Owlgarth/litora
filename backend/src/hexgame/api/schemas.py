from typing import Literal

from pydantic import BaseModel


class AiBotsOut(BaseModel):
    available: bool
    reason: Literal["off", "refused", "unavailable"] | None
    max_seats: int


class Features(BaseModel):
    ai_bots: AiBotsOut
    test_tools: bool
