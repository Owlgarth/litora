"""Who has a waiting room open at the moment. Only in memory: after a restart, all pages connect again."""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from uuid import UUID


@dataclass(frozen=True, slots=True, eq=False)
class Guest:
    """One open page. The same person can have several."""

    user_id: UUID
    changed: Callable[[], Awaitable[None]]  # sends this page the newest lobby


class Rooms:
    def __init__(self) -> None:
        self._guests: dict[UUID, list[Guest]] = {}

    def add(self, game_id: UUID, guest: Guest) -> None:
        self._guests.setdefault(game_id, []).append(guest)

    def remove(self, game_id: UUID, guest: Guest) -> None:
        guests = self._guests[game_id]
        guests.remove(guest)
        if not guests:
            del self._guests[game_id]

    def online(self, game_id: UUID) -> set[UUID]:
        return {guest.user_id for guest in self._guests.get(game_id, [])}

    async def tell(self, game_id: UUID) -> None:
        """Call this only after saving: every page reads the lobby from the database."""
        await asyncio.gather(*(guest.changed() for guest in self._guests.get(game_id, [])))
