from fastapi import APIRouter, FastAPI

from hexgame.api.schemas import Features
from hexgame.settings import get_settings


def create_app() -> FastAPI:
    app = FastAPI(
        title="Litora",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )
    router = APIRouter(prefix="/api/v1")

    @router.get("/features", response_model=Features)
    def features() -> Features:
        return Features(test_tools=get_settings().test_tools)

    @app.get("/healthz", include_in_schema=False)
    def healthz() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(router)
    return app
