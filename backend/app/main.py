from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import Settings
from .db import build_session_factory, init_schema
from .errors import register_error_handlers
from .routers import analysis, companies, evidence, survey
from .services.ai_review import build_reviewer
from .services.document_parse import build_document_parser
from .services.evidence_review import build_evidence_reviewer


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    session_factory = build_session_factory(settings.database_url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        init_schema(session_factory.kw["bind"])
        yield

    app = FastAPI(
        title="ESG-Lens API",
        version="0.1.0",
        description="ESG 보고서 업로드와 문안 검사, 그린워싱 의심 문장 분석, 공급망 자가진단 응답 저장, AI 증빙 검토 API",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.session_factory = session_factory
    # 요청마다 AI 검토기를 만든다. 테스트에서는 가짜 검토기로 바꿔 끼운다.
    app.state.reviewer_factory = lambda: build_reviewer(settings.ai_review)
    # AI 증빙 검토용 LLM과 문자 인식(Document Parse). 테스트에서는 가짜로 바꿔 끼운다.
    app.state.evidence_reviewer_factory = lambda: build_evidence_reviewer(settings.ai_review)
    app.state.document_parser_factory = lambda: build_document_parser(settings.ai_review)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["*"],
    )
    register_error_handlers(app)
    app.include_router(companies.router)
    app.include_router(analysis.router)
    app.include_router(survey.router)
    app.include_router(evidence.router)

    @app.get("/api/health", tags=["상태 확인"], summary="서버 상태 확인")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
