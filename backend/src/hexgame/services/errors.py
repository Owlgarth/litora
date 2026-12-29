"""What a service raises when something is not possible. The API turns it into an answer."""

from hexgame.engine.words import Json

STATUS = {
    "NOT_AUTHENTICATED": 401,
    "FORBIDDEN": 403,
    "NOT_IN_GAME": 403,
    "NOT_FOUND": 404,
    "RATE_LIMITED": 429,
    "INTERNAL": 500,
}


class ServiceError(Exception):
    def __init__(self, code: str, details: Json | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.details = details or {}

    @property
    def status(self) -> int:
        return STATUS.get(self.code, 409)
