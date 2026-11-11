from collections import Counter

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import AnalysisJob, Finding, JobStatus, Report
from ..schemas import FindingOut, FindingsOut, FindingSummary, JobOut
from ..services.analysis import run_analysis
from ..services.detector import DETECTOR_VERSION, SEVERITY_ORDER

router = APIRouter(prefix="/api", tags=["분석 작업"])

ACTIVE = (JobStatus.PENDING, JobStatus.PROCESSING)


def _get_job(db: Session, job_id: int) -> AnalysisJob:
    job = db.get(AnalysisJob, job_id)
    if job is None:
        raise ApiError(404, "JOB_NOT_FOUND", "분석 작업을 찾을 수 없습니다.")
    return job


@router.post(
    "/reports/{report_id}/analysis-jobs",
    response_model=JobOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="분석 요청",
    description="분석은 백그라운드에서 진행됩니다. 같은 보고서에 진행 중인 작업이 있으면 새로 만들지 않고 그 작업을 돌려줍니다.",
)
def create_job(
    report_id: int,
    request: Request,
    response: Response,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
) -> AnalysisJob:
    report = db.get(Report, report_id)
    if report is None:
        raise ApiError(404, "REPORT_NOT_FOUND", "보고서를 찾을 수 없습니다.")

    running = db.scalars(
        select(AnalysisJob).where(AnalysisJob.report_id == report_id, AnalysisJob.status.in_(ACTIVE))
    ).first()
    if running is not None:
        response.status_code = status.HTTP_200_OK
        return running

    job = AnalysisJob(report_id=report_id, detector_version=DETECTOR_VERSION)
    db.add(job)
    db.commit()
    background.add_task(run_analysis, request.app.state.session_factory, job.id, request.app.state.reviewer_factory())
    return job


@router.get("/analysis-jobs/{job_id}", response_model=JobOut, summary="분석 진행 상태 조회")
def get_job(job_id: int, db: Session = Depends(get_db)) -> AnalysisJob:
    return _get_job(db, job_id)


@router.get("/analysis-jobs/{job_id}/findings", response_model=FindingsOut, summary="문장별 탐지 결과 조회")
def list_findings(
    job_id: int,
    severity: str | None = Query(default=None, pattern="^(HIGH|MEDIUM|LOW)$"),
    category: str | None = Query(default=None, pattern="^(E|S|G|ETC)$"),
    db: Session = Depends(get_db),
) -> FindingsOut:
    job = _get_job(db, job_id)
    if job.status != JobStatus.COMPLETED:
        raise ApiError(409, "JOB_NOT_COMPLETED", "분석이 끝난 뒤에 결과를 조회할 수 있습니다.")

    all_findings = db.scalars(select(Finding).where(Finding.job_id == job_id)).all()
    items = [
        f
        for f in all_findings
        if (severity is None or f.severity == severity) and (category is None or f.category == category)
    ]
    items.sort(key=lambda f: (SEVERITY_ORDER[f.severity], f.sentence_index))

    return FindingsOut(
        job_id=job.id,
        report_title=job.report.title,
        source_type=job.report.source_type,
        sentence_count=job.sentence_count,
        summary=FindingSummary(
            total=len(all_findings),
            by_severity=dict(Counter(f.severity for f in all_findings)),
            by_category=dict(Counter(f.category for f in all_findings)),
            by_ai_verdict=dict(Counter(f.ai_verdict for f in all_findings if f.ai_verdict)),
        ),
        items=[FindingOut.model_validate(f) for f in items],
    )
