import uuid
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import Company, Report, SourceType
from ..schemas import CompanyCreate, CompanyOut, JobSummary, ReportOut, TextSubmissionCreate
from ..services.pdf_text import MIN_SENTENCE_CHARS, ExtractionError, count_pages, split_paragraphs, text_sentences

router = APIRouter(prefix="/api/companies", tags=["기업 및 보고서"])

PDF_MAGIC = b"%PDF-"
CHUNK = 1024 * 1024
MAX_TEXT_CHARS = 20_000


def _get_company(db: Session, company_id: int) -> Company:
    company = db.get(Company, company_id)
    if company is None:
        raise ApiError(404, "COMPANY_NOT_FOUND", "기업 정보를 찾을 수 없습니다.")
    return company


def to_report_out(report: Report) -> ReportOut:
    out = ReportOut.model_validate(report)
    if report.jobs:
        out.latest_job = JobSummary.model_validate(report.jobs[-1])
    return out


@router.post("", response_model=CompanyOut, status_code=status.HTTP_201_CREATED, summary="기업 등록")
def create_company(payload: CompanyCreate, db: Session = Depends(get_db)) -> Company:
    company = Company(**payload.model_dump())
    db.add(company)
    db.commit()
    return company


@router.get("/{company_id}", response_model=CompanyOut, summary="기업 조회")
def get_company(company_id: int, db: Session = Depends(get_db)) -> Company:
    return _get_company(db, company_id)


@router.get("/{company_id}/reports", response_model=list[ReportOut], summary="기업별 보고서 이력 조회")
def list_reports(company_id: int, db: Session = Depends(get_db)) -> list[ReportOut]:
    _get_company(db, company_id)
    reports = db.scalars(select(Report).where(Report.company_id == company_id).order_by(Report.id.desc())).all()
    return [to_report_out(r) for r in reports]


@router.post(
    "/{company_id}/reports",
    response_model=ReportOut,
    status_code=status.HTTP_201_CREATED,
    summary="ESG 보고서 업로드",
)
async def upload_report(
    company_id: int,
    request: Request,
    file: UploadFile = File(description="PDF 형식의 ESG 보고서"),
    title: str = Form(min_length=1, max_length=200),
    report_year: int = Form(ge=2000, le=2100),
    db: Session = Depends(get_db),
) -> ReportOut:
    _get_company(db, company_id)
    settings = request.app.state.settings

    filename = file.filename or "report.pdf"
    if not filename.lower().endswith(".pdf"):
        raise ApiError(400, "INVALID_FILE_TYPE", "PDF 파일만 업로드할 수 있습니다.")

    target_dir: Path = settings.upload_dir / str(company_id)
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"{uuid.uuid4().hex}.pdf"

    # 큰 파일을 메모리에 한 번에 올리지 않도록 나누어 저장하면서 크기를 확인한다.
    size = 0
    header = b""
    with target.open("wb") as out:
        while chunk := await file.read(CHUNK):
            if not header:
                header = chunk[: len(PDF_MAGIC)]
            size += len(chunk)
            if size > settings.max_upload_bytes:
                out.close()
                target.unlink(missing_ok=True)
                raise ApiError(413, "FILE_TOO_LARGE", f"파일 크기는 {settings.max_upload_mb}MB 이하여야 합니다.")
            out.write(chunk)

    if size == 0 or header != PDF_MAGIC:
        target.unlink(missing_ok=True)
        raise ApiError(400, "INVALID_FILE_TYPE", "PDF 형식이 아닌 파일입니다.")

    try:
        page_count = count_pages(target)
    except ExtractionError as exc:
        target.unlink(missing_ok=True)
        raise ApiError(400, exc.code, exc.message) from exc

    report = Report(
        company_id=company_id,
        title=title.strip(),
        report_year=report_year,
        original_filename=filename,
        stored_path=str(target),
        file_size=size,
        page_count=page_count,
    )
    db.add(report)
    db.commit()
    return to_report_out(report)


@router.post(
    "/{company_id}/text-submissions",
    response_model=ReportOut,
    status_code=status.HTTP_201_CREATED,
    summary="문안 붙여 넣기",
    description=(
        "PDF 보고서가 없을 때 고객사에 낼 답변이나 ESG 소개 문안을 붙여 넣어 검사합니다. "
        "빈 줄이 아닌 줄 하나를 문단 하나로 보고, 결과의 page에는 문단 번호가 들어갑니다. "
        "분석은 PDF와 같은 분석 요청 API로 시작합니다."
    ),
)
def submit_text(company_id: int, payload: TextSubmissionCreate, db: Session = Depends(get_db)) -> ReportOut:
    _get_company(db, company_id)

    text = payload.text.strip()
    if len(text) > MAX_TEXT_CHARS:
        raise ApiError(400, "TEXT_TOO_LONG", f"문안은 {MAX_TEXT_CHARS:,}자 이하로 입력해 주세요.")
    too_short = ApiError(400, "TEXT_TOO_SHORT", f"검사할 문장을 {MIN_SENTENCE_CHARS}자 이상 입력해 주세요.")
    if len(text) < MIN_SENTENCE_CHARS:
        raise too_short
    try:
        # 짧은 줄만 있으면 검사할 문장이 하나도 남지 않으므로 분석을 요청하기 전에 알려 준다.
        text_sentences(text)
    except ExtractionError as exc:
        raise too_short from exc

    report = Report(
        company_id=company_id,
        title=payload.title,
        report_year=date.today().year,
        original_filename="",
        stored_path="",
        file_size=len(text.encode("utf-8")),
        page_count=len(split_paragraphs(text)),
        source_type=SourceType.TEXT,
        source_text=text,
    )
    db.add(report)
    db.commit()
    return to_report_out(report)
