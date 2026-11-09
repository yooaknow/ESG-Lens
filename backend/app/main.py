from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import Settings
from .db import Base, build_session_factory
from .errors import register_error_handlers
from .routers import analysis, companies


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    session_factory = build_session_factory(settings.database_url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        Base.metadata.create_all(session_factory.kw["bind"])
        yield

    app = FastAPI(
        title="ESG-Lens API",
        version="0.1.0",
        description="ESG 보고서 업로드, 그린워싱 의심 문장 분석 요청, 진행 상태 및 결과 조회 API",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.session_factory = session_factory

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )
    register_error_handlers(app)
    app.include_router(companies.router)
    app.include_router(analysis.router)

    @app.get("/api/health", tags=["상태 확인"], summary="서버 상태 확인")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
