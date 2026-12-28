"""Repeatable random numbers derived from a game seed."""

import hashlib
import hmac


class GameRng:
    """Draw random values without keeping a counter between calls."""

    def __init__(self, seed: bytes) -> None:
        self._seed = seed

    def draw(self, stream: str, index: int, n: int) -> int:
        """Return an unbiased value from 0 to n - 1 for one stream position."""
        attempt = 0
        limit = (1 << 64) - ((1 << 64) % n)
        while True:
            message = f"{stream}|{index}|{attempt}".encode()
            digest = hmac.new(self._seed, message, hashlib.sha256).digest()
            x = int.from_bytes(digest[:8], "big")
            if x < limit:
                return x % n
            attempt += 1

    def shuffled[T](self, stream: str, items: list[T], start: int = 0) -> list[T]:
        """Return a Fisher-Yates shuffle using a distinct range of indexes."""
        result = items.copy()
        for k, last in enumerate(range(len(result) - 1, 0, -1)):
            other = self.draw(stream, start + k, last + 1)
            result[last], result[other] = result[other], result[last]
        return result


def seed_from(number: int) -> bytes:
    """Derive a seed from the decimal text of a number."""
    return hashlib.sha256(str(number).encode("utf-8")).digest()
