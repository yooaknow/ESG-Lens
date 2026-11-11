"""7주차 데이터 모델 설계 중 업로드부터 결과 조회까지에 필요한 테이블을 먼저 구현한다.

보고서(REPORT)는 PDF 업로드와 붙여 넣은 문안을 함께 담고, 공급망 자가진단 응답(SURVEY_RESPONSE)은
로그인 없이 공개 id로 저장하고 불러온다. 사용자(USER)는 로그인 단계에서 추가한다.
"""

from datetime import datetime, timezone
from enum import StrEnum

from sqlalchemy import ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class JobStatus(StrEnum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class SourceType(StrEnum):
    PDF = "PDF"
    TEXT = "TEXT"


class Company(Base):
    __tablename__ = "company"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    industry: Mapped[str | None] = mapped_column(String(30))
    listing: Mapped[str | None] = mapped_column(String(20))
    employees: Mapped[str | None] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    reports: Mapped[list["Report"]] = relationship(back_populates="company", cascade="all, delete-orphan")


class Report(Base):
    __tablename__ = "report"

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("company.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    report_year: Mapped[int] = mapped_column(Integer)
    original_filename: Mapped[str] = mapped_column(String(255))
    stored_path: Mapped[str] = mapped_column(String(500))
    file_size: Mapped[int] = mapped_column(Integer)
    # 붙여 넣은 문안(TEXT)은 파일이 없으므로 page_count에 문단 수를 담는다.
    page_count: Mapped[int] = mapped_column(Integer)
    uploaded_at: Mapped[datetime] = mapped_column(default=utcnow)
    # 이전 DB에 열을 더할 때 기존 행이 PDF로 채워지도록 서버 기본값을 함께 둔다.
    source_type: Mapped[str] = mapped_column(String(10), default=SourceType.PDF, server_default=SourceType.PDF.value)
    source_text: Mapped[str | None] = mapped_column(Text)

    company: Mapped[Company] = relationship(back_populates="reports")
    jobs: Mapped[list["AnalysisJob"]] = relationship(
        back_populates="report", cascade="all, delete-orphan", order_by="AnalysisJob.id"
    )


class AnalysisJob(Base):
    """같은 보고서를 다시 분석해도 이전 결과를 덮어쓰지 않도록 실행 단위로 분리한다."""

    __tablename__ = "analysis_job"

    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("report.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default=JobStatus.PENDING)
    detector_version: Mapped[str] = mapped_column(String(30))
    sentence_count: Mapped[int | None] = mapped_column(Integer)
    finding_count: Mapped[int | None] = mapped_column(Integer)
    error_code: Mapped[str | None] = mapped_column(String(50))
    error_message: Mapped[str | None] = mapped_column(Text)
    # AI 검토 단계: REVIEWED, SKIPPED(꺼짐), FAILED(실패해도 규칙 결과는 유지)
    ai_status: Mapped[str | None] = mapped_column(String(20))
    ai_model: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]

    report: Mapped[Report] = relationship(back_populates="jobs")
    findings: Mapped[list["Finding"]] = relationship(
        back_populates="job", cascade="all, delete-orphan", order_by="Finding.sentence_index"
    )
    events: Mapped[list["JobEvent"]] = relationship(
        back_populates="job", cascade="all, delete-orphan", order_by="JobEvent.id"
    )


class Finding(Base):
    __tablename__ = "finding"
    __table_args__ = (UniqueConstraint("job_id", "sentence_index", name="uq_finding_job_sentence"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("analysis_job.id", ondelete="CASCADE"), index=True)
    page: Mapped[int] = mapped_column(Integer)
    sentence_index: Mapped[int] = mapped_column(Integer)
    sentence: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(5))
    severity: Mapped[str] = mapped_column(String(10))
    risk_type: Mapped[str] = mapped_column(String(30))
    risk_types: Mapped[str] = mapped_column(String(200))
    matched_terms: Mapped[str] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(Text)
    guidance: Mapped[str] = mapped_column(Text, default="")
    has_quantitative_evidence: Mapped[bool]
    ai_verdict: Mapped[str | None] = mapped_column(String(30))
    ai_reason: Mapped[str | None] = mapped_column(Text)
    ai_suggestion: Mapped[str | None] = mapped_column(Text)
    ai_evidence_needed: Mapped[str | None] = mapped_column(Text)
    # 외부 근거 교차 검증은 하지 않기로 했다. 응답 형식을 유지하려고 NOT_CHECKED로만 둔다.
    verification_status: Mapped[str] = mapped_column(String(20), default="NOT_CHECKED")

    job: Mapped[AnalysisJob] = relationship(back_populates="findings")


class JobEvent(Base):
    __tablename__ = "job_event"

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("analysis_job.id", ondelete="CASCADE"), index=True)
    event_type: Mapped[str] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    job: Mapped[AnalysisJob] = relationship(back_populates="events")


class SurveyResponse(Base):
    """공급망 ESG 자가진단 응답. 로그인 없이 추측하기 어려운 공개 id로만 다시 불러온다.

    문항별 판정은 화면에서 하고, 서버는 받은 내용을 그대로 저장한 뒤 요약 지표만 계산한다.
    """

    __tablename__ = "survey_response"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    criteria_version: Mapped[str] = mapped_column(String(60))
    # 기업 정보, 문항별 답변, 문항별 판정은 JSON 문자열로 저장한다.
    profile: Mapped[str] = mapped_column(Text)
    answers: Mapped[str] = mapped_column(Text)
    results: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow)


class EvidenceReview(Base):
    """AI 증빙 검토 한 번. 자가진단의 증빙 체크 하나에 올린 파일 묶음을 읽은 결과를 담는다.

    로그인 없이 추측하기 어려운 공개 id로만 조회한다. 올린 파일은 공개하지 않는 경로에 두고,
    파일 목록(files)과 검토 결과(result)는 JSON 문자열로 저장한다.
    """

    __tablename__ = "evidence_review"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    item_id: Mapped[str] = mapped_column(String(20))
    check_id: Mapped[str] = mapped_column(String(50))
    doc_type: Mapped[str] = mapped_column(String(30))
    doc_label: Mapped[str] = mapped_column(String(100))
    company_name: Mapped[str | None] = mapped_column(String(100))
    # 자가진단 응답과 묶을 때 쓰는 공개 id. 응답을 저장하기 전에 검토할 수도 있으므로 외래키로 묶지 않는다.
    survey_response_id: Mapped[str | None] = mapped_column(String(32), index=True)
    status: Mapped[str] = mapped_column(String(20), default=JobStatus.PENDING)
    files: Mapped[str] = mapped_column(Text)
    result: Mapped[str | None] = mapped_column(Text)
    model: Mapped[str | None] = mapped_column(String(50))
    error_code: Mapped[str | None] = mapped_column(String(50))
    error_message: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    started_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]
