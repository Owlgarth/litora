import asyncio
import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from hexgame.api import accounts, games, live, social, testing, tutorial
from hexgame.api.deps import Services, Shared, same_site, services_of
from hexgame.api.messages import ErrorOut, LiveTypes, error_body, parse_command
from hexgame.api.page import Page
from hexgame.api.schemas import AiBotsOut, Features
from hexgame.db.database import Database
from hexgame.services.ai import MOST_SEATS, AiBots
from hexgame.services.errors import ServiceError
from hexgame.services.live import LiveGames
from hexgame.settings import get_settings


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(levelname)s:  %(name)s: %(message)s")
    db = Database(settings.database_url)
    ai = AiBots(settings, parse_command)
    ai.start()
    games = LiveGames(db, (settings.bot_min_think_ms, settings.bot_max_think_ms), ai)
    app.state.services = Services(db, games, ai)
    cleaner = asyncio.create_task(games.forget_unused())
    yield
    cleaner.cancel()
    await games.close()
    await ai.close()
    await db.close()


def error_answer(problem: ServiceError) -> JSONResponse:
    """The one form that all errors have."""
    body = ErrorOut(error=error_body(problem.code, problem.details))
    return JSONResponse(body.model_dump(mode="json"), status_code=problem.status)


def create_app(page: Path | None = None) -> FastAPI:
    """With `page`, the folder of the built page, the server serves the page too."""
    app = FastAPI(
        lifespan=lifespan,
        title="Litora",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )
    router = APIRouter(prefix="/api/v1", responses={"4XX": {"model": ErrorOut}})

    @app.exception_handler(ServiceError)
    async def refused(request: Request, problem: ServiceError) -> JSONResponse:
        return error_answer(problem)

    @app.exception_handler(RequestValidationError)
    async def wrong_shape(request: Request, problem: RequestValidationError) -> Response:
        """The usual answer of FastAPI, but as plain ASCII: letters that are not valid would break it."""
        text = json.dumps({"detail": jsonable_encoder(problem.errors())})
        return Response(text, status_code=422, media_type="application/json")

    @app.exception_handler(404)
    async def no_such_path(request: Request, problem: Exception) -> JSONResponse:
        return error_answer(ServiceError("NOT_FOUND"))

    @app.exception_handler(500)
    async def broken(request: Request, problem: Exception) -> JSONResponse:
        """The log gets the whole story, the browser only that something went wrong."""
        return error_answer(ServiceError("INTERNAL"))

    @app.middleware("http")
    async def only_our_pages(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        if request.method not in ("GET", "HEAD") and not same_site(request):
            return error_answer(ServiceError("FORBIDDEN"))
        return await call_next(request)

    @router.get("/features", response_model=Features)
    async def features(services: Shared) -> Features:
        """What this server can do. The page asks before it offers something."""
        problem = services.ai.problem
        bots = AiBotsOut(available=problem is None, reason=problem, max_seats=MOST_SEATS)
        return Features(ai_bots=bots, test_tools=get_settings().test_tools)

    @app.get("/healthz", include_in_schema=False)
    def healthz() -> dict[str, str]:
        """The server runs. This does not ask the database."""
        return {"status": "ok"}

    @app.get("/readyz", include_in_schema=False)
    async def readyz(request: Request) -> JSONResponse:
        """The server can work: the database answers and has its tables."""
        if await services_of(request).db.is_ready():
            return JSONResponse({"status": "ready"})
        return JSONResponse({"status": "no database"}, status_code=503)

    @app.webhooks.get("live-connection", response_model=LiveTypes)
    def live_connection() -> None:
        """Only a description of the messages on /api/v1/ws/games/{id}. The browser gets its types from it."""

    router.include_router(accounts.router)
    router.include_router(social.router)
    router.include_router(games.router)
    router.include_router(live.router)
    router.include_router(tutorial.router)
    if get_settings().test_tools:
        router.include_router(testing.router)
    app.include_router(router)
    if page:  # last: it answers every address that nothing above has
        app.mount("/", Page(directory=page), name="page")
    return app
