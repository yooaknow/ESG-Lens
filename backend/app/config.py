import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Settings:
    """실행 환경별 설정. 환경변수로 덮어쓸 수 있다."""

    data_dir: Path = field(default_factory=lambda: Path(os.getenv("ESG_LENS_DATA_DIR", BACKEND_DIR / "data")))
    max_upload_mb: int = int(os.getenv("ESG_LENS_MAX_UPLOAD_MB", "20"))
    cors_origins: tuple[str, ...] = tuple(
        os.getenv("ESG_LENS_CORS_ORIGINS", "http://localhost:5173,http://localhost:5190").split(",")
    )

    @property
    def upload_dir(self) -> Path:
        # 원본 보고서는 정적 파일로 공개하지 않는 별도 경로에 둔다.
        return self.data_dir / "uploads"

    @property
    def database_url(self) -> str:
        return f"sqlite:///{(self.data_dir / 'esg_lens.db').as_posix()}"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024
