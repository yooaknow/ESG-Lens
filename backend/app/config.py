import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


def load_env_file(path: Path) -> list[str]:
    """KEY=VALUE 형식의 .env 파일을 환경변수로 읽어 들이고, 새로 넣은 키 이름을 돌려준다.

    API 키를 코드나 저장소에 넣지 않고 로컬 파일(.gitignore 대상)에만 두기 위해 쓴다.
    터미널에서 이미 설정한 환경변수가 있으면 그 값을 덮어쓰지 않는다.
    """
    if not path.is_file():
        return []
    loaded: list[str] = []
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.removeprefix("export ").strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        if key and value and key not in os.environ:
            os.environ[key] = value
            loaded.append(key)
    return loaded


# 설정값이 아래 Settings 정의 시점에 읽히므로 그보다 먼저 backend/.env를 불러온다.
load_env_file(Path(os.getenv("ESG_LENS_ENV_FILE", BACKEND_DIR / ".env")))


@dataclass(frozen=True)
class Settings:
    """실행 환경별 설정. 환경변수로 덮어쓸 수 있다."""

    data_dir: Path = field(default_factory=lambda: Path(os.getenv("ESG_LENS_DATA_DIR", BACKEND_DIR / "data")))
    max_upload_mb: int = int(os.getenv("ESG_LENS_MAX_UPLOAD_MB", "20"))
    # AI 증빙 검토에 올리는 파일 한 개의 한도와, 한 번에 올리는 파일 전체의 한도
    evidence_max_file_mb: int = int(os.getenv("ESG_LENS_EVIDENCE_MAX_FILE_MB", "10"))
    evidence_max_total_mb: int = int(os.getenv("ESG_LENS_EVIDENCE_MAX_TOTAL_MB", "20"))
    # auto: LLM API 키(UPSTAGE_API_KEY)가 있으면 AI 검토를 켠다. on: 항상 시도, off: 끈다.
    # 모델과 주소 같은 LLM 설정은 services/ai_review.py의 ESG_LENS_LLM_* 환경변수로 바꾼다.
    ai_review: str = os.getenv("ESG_LENS_AI_REVIEW", "auto")
    cors_origins: tuple[str, ...] = tuple(
        os.getenv("ESG_LENS_CORS_ORIGINS", "http://localhost:5173,http://localhost:5190").split(",")
    )

    @property
    def upload_dir(self) -> Path:
        # 원본 보고서는 정적 파일로 공개하지 않는 별도 경로에 둔다.
        return self.data_dir / "uploads"

    @property
    def evidence_dir(self) -> Path:
        # 증빙 검토용 원본 파일. 보고서와 마찬가지로 공개하지 않는다.
        return self.upload_dir / "evidence"

    @property
    def database_url(self) -> str:
        return f"sqlite:///{(self.data_dir / 'esg_lens.db').as_posix()}"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024
