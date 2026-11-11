import json
import shutil
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Request, UploadFile, status
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import EvidenceReview
from ..schemas import EvidenceFileOut, EvidenceRequirementSpecOut, EvidenceReviewOut, EvidenceSpecOut
from ..services.evidence_review import run_evidence_review
from ..services.evidence_specs import evidence_specs, find_spec
from ..services.evidence_text import TEXT_NONE
from ..services.pdf_text import ExtractionError, count_pages

router = APIRouter(prefix="/api", tags=["AI 증빙 검토"])

MAX_FILES = 12
CHUNK = 1024 * 1024
# 확장자별 파일 종류와 파일 앞부분에 있어야 하는 표식(매직 바이트)
FILE_TYPES: dict[str, tuple[str, bytes]] = {
    ".pdf": ("pdf", b"%PDF-"),
    ".png": ("image", b"\x89PNG\r\n\x1a\n"),
    ".jpg": ("image", b"\xff\xd8\xff"),
    ".jpeg": ("image", b"\xff\xd8\xff"),
}
HEADER_BYTES = max(len(magic) for _, magic in FILE_TYPES.values())


def to_evidence_review_out(row: EvidenceReview) -> EvidenceReviewOut:
    files = json.loads(row.files)
    return EvidenceReviewOut(
        id=row.id,
        item_id=row.item_id,
        check_id=row.check_id,
        doc_label=row.doc_label,
        status=row.status,
        files=[EvidenceFileOut(name=f["name"], pages=f["pages"], text_source=f.get("text_source", TEXT_NONE)) for f in files],
        result=json.loads(row.result) if row.result else None,
        model=row.model,
        error_code=row.error_code,
        error_message=row.error_message,
        created_at=row.created_at,
        finished_at=row.finished_at,
    )


def _display_name(upload: UploadFile, no: int) -> str:
    # 브라우저가 경로를 붙여 보내는 경우가 있어 파일 이름만 남긴다.
    name = (upload.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    return name[:255] or f"file{no}"


async def _save(upload: UploadFile, target: Path, max_file: int, max_left: int, settings) -> tuple[int, bytes]:
    """큰 파일을 메모리에 한 번에 올리지 않도록 나누어 저장하면서 파일 하나와 전체 크기를 확인한다."""
    size = 0
    header = b""
    with target.open("wb") as out:
        while chunk := await upload.read(CHUNK):
            if len(header) < HEADER_BYTES:
                header += chunk[: HEADER_BYTES - len(header)]
            size += len(chunk)
            if size > max_file:
                raise ApiError(413, "FILE_TOO_LARGE", f"파일 하나는 {settings.evidence_max_file_mb}MB 이하여야 합니다.")
            if size > max_left:
                raise ApiError(
                    413, "FILE_TOO_LARGE", f"한 번에 올리는 파일은 모두 합쳐 {settings.evidence_max_total_mb}MB 이하여야 합니다."
                )
            out.write(chunk)
    return size, header


@router.get(
    "/evidence-specs",
    response_model=list[EvidenceSpecOut],
    summary="AI 증빙 검토 지원 증빙 목록",
    description="파일을 올려 AI로 검토할 수 있는 증빙(진단 문항 id와 증빙 체크 id의 쌍)과 서류별 요구사항입니다.",
)
def list_evidence_specs() -> list[EvidenceSpecOut]:
    return [
        EvidenceSpecOut(
            item_id=spec.item_id,
            check_id=spec.check_id,
            doc_type=spec.doc_type,
            doc_label=spec.doc_label,
            requirements=[EvidenceRequirementSpecOut(id=r.id, label=r.label) for r in spec.requirements],
        )
        for spec in evidence_specs()
    ]


@router.post(
    "/evidence-reviews",
    response_model=EvidenceReviewOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="증빙 파일 AI 검토 요청",
    description=(
        "체크한 증빙의 실제 파일(PDF, PNG, JPG)을 올리면 백그라운드에서 글자를 읽고 요구사항별로 검토합니다. "
        f"파일은 {MAX_FILES}개까지 올릴 수 있습니다. 진행 상태와 결과는 조회 API로 확인합니다. "
        "최종 판정은 서버 규칙으로 정하며, 서류의 위조나 허위 여부는 판단하지 않습니다."
    ),
)
async def create_evidence_review(
    request: Request,
    background: BackgroundTasks,
    item_id: str = Form(description="진단 문항 id (예: E-3-2)"),
    check_id: str = Form(description="증빙 체크 id (예: bills)"),
    files: list[UploadFile] = File(description="증빙 파일 1~12개 (PDF, PNG, JPG)"),
    company_name: str | None = Form(default=None, max_length=100, description="서류의 회사명과 대조할 회사명"),
    survey_response_id: str | None = Form(default=None, max_length=32, description="묶을 자가진단 응답 id"),
    db: Session = Depends(get_db),
) -> EvidenceReviewOut:
    spec = find_spec(item_id, check_id)
    if spec is None:
        raise ApiError(400, "EVIDENCE_NOT_SUPPORTED", "AI 검토를 지원하지 않는 증빙입니다.")
    if len(files) > MAX_FILES:
        raise ApiError(400, "TOO_MANY_FILES", f"파일은 한 번에 {MAX_FILES}개까지 올릴 수 있습니다.")

    names = [_display_name(upload, no) for no, upload in enumerate(files, start=1)]
    for name in names:
        if Path(name).suffix.lower() not in FILE_TYPES:
            raise ApiError(400, "INVALID_FILE_TYPE", f"PDF, PNG, JPG 파일만 올릴 수 있습니다. ({name})")

    settings = request.app.state.settings
    review_id = uuid.uuid4().hex
    target_dir: Path = settings.evidence_dir / review_id
    target_dir.mkdir(parents=True, exist_ok=True)
    max_file = settings.evidence_max_file_mb * 1024 * 1024
    max_total = settings.evidence_max_total_mb * 1024 * 1024

    entries = []
    total = 0
    try:
        # 크기와 형식을 모든 파일에서 먼저 확인한 뒤 PDF를 연다.
        for no, (upload, name) in enumerate(zip(files, names, strict=True), start=1):
            ext = Path(name).suffix.lower()
            kind, magic = FILE_TYPES[ext]
            target = target_dir / f"{no}{ext}"
            size, header = await _save(upload, target, max_file, max_total - total, settings)
            total += size
            if size == 0 or not header.startswith(magic):
                raise ApiError(400, "INVALID_FILE_TYPE", f"파일 내용이 확장자({ext})와 맞지 않습니다. ({name})")
            entries.append(
                {"name": name, "path": str(target), "kind": kind, "pages": 1, "size": size, "text_source": TEXT_NONE}
            )
        for entry in entries:
            if entry["kind"] == "pdf":
                try:
                    entry["pages"] = count_pages(Path(entry["path"]))
                except ExtractionError as exc:
                    raise ApiError(400, exc.code, f"{exc.message} ({entry['name']})") from exc
    except ApiError:
        shutil.rmtree(target_dir, ignore_errors=True)
        raise

    company = (company_name or "").strip() or None
    review = EvidenceReview(
        id=review_id,
        item_id=spec.item_id,
        check_id=spec.check_id,
        doc_type=spec.doc_type,
        doc_label=spec.doc_label,
        company_name=company,
        survey_response_id=(survey_response_id or "").strip() or None,
        files=json.dumps(entries, ensure_ascii=False),
    )
    db.add(review)
    db.commit()

    state = request.app.state
    background.add_task(
        run_evidence_review,
        state.session_factory,
        review.id,
        state.evidence_reviewer_factory(),
        state.document_parser_factory(),
    )
    return to_evidence_review_out(review)


@router.get("/evidence-reviews/{review_id}", response_model=EvidenceReviewOut, summary="증빙 AI 검토 결과 조회")
def get_evidence_review(review_id: str, db: Session = Depends(get_db)) -> EvidenceReviewOut:
    row = db.get(EvidenceReview, review_id)
    if row is None:
        raise ApiError(404, "EVIDENCE_REVIEW_NOT_FOUND", "증빙 검토 결과를 찾을 수 없습니다.")
    return to_evidence_review_out(row)
