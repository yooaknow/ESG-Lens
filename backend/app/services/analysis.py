"""분석 작업 실행. API 요청과 분리된 백그라운드 작업으로 돌아간다.

문장 나누기 → 규칙 기반 1차 탐지 → (켜져 있으면) LLM 2차 검토 순서로 진행한다.
PDF 보고서는 쪽 단위로 텍스트를 추출하고, 붙여 넣은 문안은 문단 단위로 나눈다. 두 경우 모두 같은 기준으로
문장을 나누며 Finding.page에는 쪽 번호나 문단 번호가 들어간다.
AI 검토가 꺼져 있거나 실패해도 규칙 기반 결과로 작업을 완료한다.
"""

import json
import logging
from collections import Counter
from pathlib import Path

from sqlalchemy.orm import Session, sessionmaker

from ..models import AnalysisJob, Finding, JobEvent, JobStatus, Report, SourceType, utcnow
from .ai_review import ReviewCandidate, ReviewContext, Reviewer, ReviewUnavailable
from .detector import detect
from .pdf_text import ExtractionError, Sentence, extract_sentences, text_sentences

logger = logging.getLogger(__name__)

VERDICT_LABEL = {
    "LIKELY_GREENWASHING": "그린워싱 가능성 높음",
    "NEEDS_EVIDENCE": "근거 보완 필요",
    "ACCEPTABLE": "표현 적절",
}


def _event(session: Session, job: AnalysisJob, event_type: str, message: str) -> None:
    session.add(JobEvent(job_id=job.id, event_type=event_type, message=message))
    session.commit()


def _sentences(report: Report) -> tuple[list[Sentence], str]:
    """보고서 종류에 맞게 문장을 나누고, 진행 기록에 남길 문구를 함께 돌려준다."""
    if report.source_type == SourceType.TEXT:
        sentences = text_sentences(report.source_text or "")
        return sentences, f"문단 {report.page_count}개에서 문장 {len(sentences)}개를 나눴습니다."
    sentences = extract_sentences(Path(report.stored_path))
    pages = max((s.page for s in sentences), default=0)
    return sentences, f"{pages}쪽에서 문장 {len(sentences)}개를 추출했습니다."


def _review_with_ai(session: Session, job: AnalysisJob, findings: list[Finding], reviewer: Reviewer | None) -> None:
    if reviewer is None:
        job.ai_status = "SKIPPED"
        session.commit()
        _event(session, job, "AI_SKIPPED", "AI 검토가 꺼져 있어 규칙 기반 결과만 제공합니다.")
        return
    if not findings:
        job.ai_status = "SKIPPED"
        session.commit()
        _event(session, job, "AI_SKIPPED", "의심 문장이 없어 AI 검토를 건너뛰었습니다.")
        return

    report = job.report
    context = ReviewContext(
        company_name=report.company.name,
        industry=report.company.industry,
        report_title=report.title,
        report_year=report.report_year,
    )
    candidates = [
        ReviewCandidate(
            sentence_index=f.sentence_index,
            page=f.page,
            sentence=f.sentence,
            category=f.category,
            risk_types=tuple(f.risk_types.split(",")),
            matched_terms=tuple(json.loads(f.matched_terms)),
        )
        for f in findings
    ]

    try:
        reviews = reviewer.review(candidates, context)
    except ReviewUnavailable as exc:
        job.ai_status = "FAILED"
        session.commit()
        _event(session, job, "AI_FAILED", f"{exc.message} 규칙 기반 결과는 그대로 제공합니다.")
        return

    by_index = {f.sentence_index: f for f in findings}
    for review in reviews:
        finding = by_index.get(review.sentence_index)
        if finding is None:
            continue
        finding.ai_verdict = review.verdict
        finding.ai_reason = review.reason
        finding.ai_suggestion = review.suggested_revision
        finding.ai_evidence_needed = json.dumps(review.evidence_needed, ensure_ascii=False)

    job.ai_status = "REVIEWED"
    job.ai_model = reviewer.model
    session.commit()
    counts = Counter(r.verdict for r in reviews)
    summary = ", ".join(f"{VERDICT_LABEL[v]} {counts[v]}건" for v in VERDICT_LABEL if counts[v])
    _event(session, job, "AI_REVIEWED", f"{reviewer.model}가 의심 문장 {len(reviews)}건을 다시 검토했습니다. {summary}")


def run_analysis(session_factory: sessionmaker[Session], job_id: int, reviewer: Reviewer | None = None) -> None:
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
            sentences, extracted = _sentences(job.report)
        except ExtractionError as exc:
            job.status = JobStatus.FAILED
            job.error_code = exc.code
            job.error_message = exc.message
            job.finished_at = utcnow()
            session.commit()
            _event(session, job, "FAILED", exc.message)
            return

        _event(session, job, "TEXT_EXTRACTED", extracted)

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
                    guidance=result.guidance,
                    has_quantitative_evidence=result.has_quantitative_evidence,
                )
            )
        session.add_all(findings)
        job.sentence_count = len(sentences)
        job.finding_count = len(findings)
        session.commit()
        _event(session, job, "DETECTED", f"그린워싱 의심 문장 {len(findings)}건을 찾았습니다.")

        _review_with_ai(session, job, findings, reviewer)

        job.status = JobStatus.COMPLETED
        job.finished_at = utcnow()
        session.commit()
        _event(session, job, "COMPLETED", "분석이 완료되었습니다.")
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
