"""분석 작업 실행. API 요청과 분리된 백그라운드 작업으로 돌아간다."""

import json
import logging
from pathlib import Path

from sqlalchemy.orm import Session, sessionmaker

from ..models import AnalysisJob, Finding, JobEvent, JobStatus, utcnow
from .detector import detect
from .pdf_text import ExtractionError, extract_sentences

logger = logging.getLogger(__name__)


def _event(session: Session, job: AnalysisJob, event_type: str, message: str) -> None:
    session.add(JobEvent(job_id=job.id, event_type=event_type, message=message))
    session.commit()


def run_analysis(session_factory: sessionmaker[Session], job_id: int) -> None:
    session = session_factory()
    try:
        job = session.get(AnalysisJob, job_id)
        if job is None or job.status != JobStatus.PENDING:
            return

        job.status = JobStatus.PROCESSING
        job.started_at = utcnow()
        session.commit()
        _event(session, job, "STARTED", "분석을 시작했습니다.")

        try:
            sentences = extract_sentences(Path(job.report.stored_path))
        except ExtractionError as exc:
            job.status = JobStatus.FAILED
            job.error_code = exc.code
            job.error_message = exc.message
            job.finished_at = utcnow()
            session.commit()
            _event(session, job, "FAILED", exc.message)
            return

        pages = max(s.page for s in sentences)
        _event(session, job, "TEXT_EXTRACTED", f"{pages}쪽에서 문장 {len(sentences)}개를 추출했습니다.")

        findings = []
        for sentence in sentences:
            result = detect(sentence.text)
            if result is None:
                continue
            findings.append(
                Finding(
                    job_id=job.id,
                    page=sentence.page,
                    sentence_index=sentence.index,
                    sentence=sentence.text,
                    category=result.category,
                    severity=result.severity,
                    risk_type=result.risk_type,
                    risk_types=",".join(result.risk_types),
                    matched_terms=json.dumps(list(result.matched_terms), ensure_ascii=False),
                    reason=result.reason,
                    has_quantitative_evidence=result.has_quantitative_evidence,
                )
            )
        session.add_all(findings)

        job.sentence_count = len(sentences)
        job.finding_count = len(findings)
        job.status = JobStatus.COMPLETED
        job.finished_at = utcnow()
        session.commit()
        _event(session, job, "DETECTED", f"그린워싱 의심 문장 {len(findings)}건을 찾았습니다.")
        _event(session, job, "COMPLETED", "분석이 완료되었습니다. 외부 근거 교차 검증은 다음 단계에서 진행됩니다.")
    except Exception:  # 예상하지 못한 오류도 작업 상태에 남겨 화면이 대기 상태로 멈추지 않게 한다.
        logger.exception("analysis job %s failed", job_id)
        session.rollback()
        job = session.get(AnalysisJob, job_id)
        if job is not None:
            job.status = JobStatus.FAILED
            job.error_code = "INTERNAL_ERROR"
            job.error_message = "분석 중 알 수 없는 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
            job.finished_at = utcnow()
            session.commit()
            _event(session, job, "FAILED", job.error_message)
    finally:
        session.close()
