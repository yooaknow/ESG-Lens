import json
from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator


def _as_utc(value: datetime) -> datetime:
    # SQLite는 시간대 정보를 저장하지 않으므로 응답할 때 UTC임을 붙여 화면에서 현지 시각으로 바꿀 수 있게 한다.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


UtcDatetime = Annotated[datetime, AfterValidator(_as_utc)]


class CompanyCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    industry: str | None = Field(default=None, max_length=30)
    listing: str | None = Field(default=None, max_length=20)
    employees: str | None = Field(default=None, max_length=30)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("기업명을 입력해 주세요.")
        return value


class CompanyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    industry: str | None
    listing: str | None
    employees: str | None
    created_at: UtcDatetime


class JobSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    finding_count: int | None
    created_at: UtcDatetime
    finished_at: UtcDatetime | None


class TextSubmissionCreate(BaseModel):
    """PDF 대신 붙여 넣은 문안. 길이 검사는 오류 코드를 구분하려고 라우터에서 한다."""

    title: str = Field(min_length=1, max_length=200)
    text: str

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("제목을 입력해 주세요.")
        return value


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company_id: int
    title: str
    source_type: str
    report_year: int
    original_filename: str
    file_size: int
    page_count: int
    uploaded_at: UtcDatetime
    latest_job: JobSummary | None = None


class JobEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    event_type: str
    message: str
    created_at: UtcDatetime


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    report_id: int
    status: str
    detector_version: str
    sentence_count: int | None
    finding_count: int | None
    error_code: str | None
    error_message: str | None
    ai_status: str | None
    ai_model: str | None
    created_at: UtcDatetime
    started_at: UtcDatetime | None
    finished_at: UtcDatetime | None
    events: list[JobEventOut] = []


class FindingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    page: int
    sentence_index: int
    sentence: str
    category: str
    severity: str
    risk_type: str
    risk_types: list[str]
    matched_terms: list[str]
    reason: str
    guidance: str
    has_quantitative_evidence: bool
    verification_status: str
    ai_verdict: str | None
    ai_reason: str | None
    ai_suggestion: str | None
    ai_evidence_needed: list[str] | None

    @field_validator("ai_evidence_needed", mode="before")
    @classmethod
    def parse_evidence(cls, value: str | list[str] | None) -> list[str] | None:
        return json.loads(value) if isinstance(value, str) else value

    @field_validator("risk_types", mode="before")
    @classmethod
    def split_types(cls, value: str | list[str]) -> list[str]:
        return value.split(",") if isinstance(value, str) else value

    @field_validator("matched_terms", mode="before")
    @classmethod
    def parse_terms(cls, value: str | list[str]) -> list[str]:
        return json.loads(value) if isinstance(value, str) else value


class FindingSummary(BaseModel):
    total: int
    by_severity: dict[str, int]
    by_category: dict[str, int]
    by_ai_verdict: dict[str, int]


class FindingsOut(BaseModel):
    job_id: int
    report_title: str
    source_type: str
    sentence_count: int | None
    summary: FindingSummary
    items: list[FindingOut]


# 공급망 ESG 자가진단 응답. 판정은 화면에서 하고 서버는 저장과 요약 계산만 맡는다.
SurveyStatus = Literal["CONFIRMED", "PARTIAL", "NOT_BUILT", "NOT_APPLICABLE", "NEEDS_CHECK"]
SURVEY_STATUSES: tuple[str, ...] = ("CONFIRMED", "PARTIAL", "NOT_BUILT", "NOT_APPLICABLE", "NEEDS_CHECK")

_Str20 = Annotated[str, StringConstraints(max_length=20)]
_Str40 = Annotated[str, StringConstraints(max_length=40)]
_Str50 = Annotated[str, StringConstraints(max_length=50)]


class EvidenceRef(BaseModel):
    """증빙 체크 하나를 뒷받침하는 AI 증빙 검토. 판정을 화면에 반영했는지(applied)는 사용자가 정한다."""

    review_id: str = Field(min_length=1, max_length=32)
    verdict: str | None = Field(default=None, max_length=20)
    applied: bool = False


class SurveyAnswer(BaseModel):
    choice_id: str | None = Field(default=None, max_length=50)
    checks: list[_Str50] = Field(default_factory=list, max_length=20)
    facts: list[_Str50] = Field(default_factory=list, max_length=20)
    extra: str | None = Field(default=None, max_length=50)
    values: dict[_Str50, _Str50] = Field(default_factory=dict, max_length=20)
    note: str = Field(default="", max_length=1000)
    # 증빙 체크 id별로 그 체크를 뒷받침하는 AI 증빙 검토
    evidence: dict[_Str50, EvidenceRef] = Field(default_factory=dict, max_length=20)


class SurveyItemResult(BaseModel):
    item_id: str = Field(min_length=1, max_length=20)
    # null은 아직 답하지 않은 문항이다.
    status: SurveyStatus | None = None
    reason: str = Field(default="", max_length=500)


class SurveyResponseIn(BaseModel):
    criteria_version: str = Field(min_length=1, max_length=60)
    profile: dict[_Str40, _Str40 | None] = Field(default_factory=dict, max_length=10)
    answers: dict[_Str20, SurveyAnswer] = Field(default_factory=dict, max_length=100)
    results: list[SurveyItemResult] = Field(default_factory=list, max_length=100)


class SurveySummary(BaseModel):
    total: int
    answered: int
    counts: dict[str, int]
    fulfillment_rate: float | None
    progress_rate: float


class SurveyResponseOut(SurveyResponseIn):
    id: str
    created_at: UtcDatetime
    updated_at: UtcDatetime
    summary: SurveySummary


# AI 증빙 검토. 판정(verdict)은 LLM이 아니라 서버 규칙으로 계산한다.
EvidenceReviewStatus = Literal["PENDING", "PROCESSING", "COMPLETED", "FAILED"]
EvidenceVerdict = Literal["MET", "PARTIAL", "NOT_MET", "WRONG_DOCUMENT"]
RequirementStatus = Literal["MET", "NOT_MET", "UNCLEAR"]
CompanyMatch = Literal["MATCH", "MISMATCH", "NOT_FOUND", "NOT_CHECKED"]
TextSource = Literal["PDF_TEXT", "DOCUMENT_PARSE", "NONE"]


class EvidenceRequirementSpecOut(BaseModel):
    id: str
    label: str


class EvidenceSpecOut(BaseModel):
    item_id: str
    check_id: str
    doc_type: str
    doc_label: str
    requirements: list[EvidenceRequirementSpecOut]


class EvidenceFileOut(BaseModel):
    name: str
    pages: int
    text_source: TextSource


class EvidenceRequirementOut(BaseModel):
    id: str
    label: str
    status: RequirementStatus
    detail: str
    location: str


class EvidenceResultOut(BaseModel):
    verdict: EvidenceVerdict
    document_type_ok: bool
    detected_document: str
    company_name_found: str | None
    company_match: CompanyMatch
    period: str | None
    requirements: list[EvidenceRequirementOut]
    summary: str
    notes: list[str]


class EvidenceReviewOut(BaseModel):
    id: str
    item_id: str
    check_id: str
    doc_label: str
    status: EvidenceReviewStatus
    files: list[EvidenceFileOut]
    result: EvidenceResultOut | None
    model: str | None
    error_code: str | None
    error_message: str | None
    created_at: UtcDatetime
    finished_at: UtcDatetime | None
