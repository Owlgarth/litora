"""The built page, served by the server itself: for a computer without the development tools. In development, Vite
serves it."""

import mimetypes

from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.types import Receive, Scope, Send

# Windows takes these from its registry, where another program can have changed them. Then the page stays empty.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")


class Page(StaticFiles):
    """The files of the page. Every other address gives index.html too: the page itself decides what to show."""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":  # a WebSocket to an address that does not exist
            await send({"type": "websocket.close"})
            return
        await super().__call__(scope, receive, send)

    async def get_response(self, path: str, scope: Scope) -> Response:
        address: str = scope["path"]  # `path` has the slashes of the system
        try:
            response = await super().get_response(path, scope)
        except HTTPException as problem:
            # A missing file of the page and a wrong address of the API have to stay missing.
            if problem.status_code != 404 or address.startswith(("/api/", "/assets/")):
                raise
            response = await super().get_response("index.html", scope)
        # The files in assets/ get a new name with every change. The others are asked about each time, otherwise the
        # browser could still show the old page after an update.
        if not address.startswith("/assets/"):
            response.headers["Cache-Control"] = "no-cache"
        return response
