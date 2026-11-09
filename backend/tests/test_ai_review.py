import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.services.ai_review import (
    AI_MODEL,
    FALLBACK_BETA,
    ClaudeReviewer,
    ReviewCandidate,
    ReviewContext,
    ReviewUnavailable,
    SentenceReview,
    build_reviewer,
)
from tests.conftest import upload_and_analyze

CONTEXT = ReviewContext(company_name="그린스텝테크", industry="MANUFACTURING", report_title="2025 보고서", report_year=2025)
CANDIDATE = ReviewCandidate(
    sentence_index=7,
    page=2,
    sentence="당사의 모든 제품은 100% 친환경 소재로 만들어집니다.",
    category="E",
    risk_types=("ABSOLUTE", "VAGUE"),
    matched_terms=("100% 친환경",),
)


class FakeReviewer:
    model = "fake-reviewer"

    def __init__(self, fail: bool = False):
        self.fail = fail
        self.calls: list[list[ReviewCandidate]] = []

    def review(self, candidates, context):
        self.calls.append(candidates)
        if self.fail:
            raise ReviewUnavailable("AI_CONNECTION", "AI 검토 서버에 연결하지 못했습니다.")
        return [
            SentenceReview(
                sentence_index=c.sentence_index,
                verdict="LIKELY_GREENWASHING" if "ABSOLUTE" in c.risk_types else "NEEDS_EVIDENCE",
                reason="근거 없이 단정하는 표현입니다.",
                suggested_revision="제품 포장재의 [수치]%를 재생 소재로 만들었습니다.",
                evidence_needed=["재생 소재 사용 비율 산정 자료"],
            )
            for c in candidates
        ]


def test_ai_review_results_are_saved_with_findings(client: TestClient, company_id: int, sample_pdf: bytes) -> None:
    reviewer = FakeReviewer()
    client.app.state.reviewer_factory = lambda: reviewer

    job_id = upload_and_analyze(client, company_id, sample_pdf)
    job = client.get(f"/api/analysis-jobs/{job_id}").json()
    assert job["status"] == "COMPLETED"
    assert job["ai_status"] == "REVIEWED"
    assert job["ai_model"] == "fake-reviewer"
    assert "AI_REVIEWED" in [e["event_type"] for e in job["events"]]

    # 규칙이 찾은 10개 문장이 한 번에 검토 대상으로 넘어가고, 회사와 보고서 정보가 함께 전달된다.
    assert len(reviewer.calls) == 1 and len(reviewer.calls[0]) == 10

    body = client.get(f"/api/analysis-jobs/{job_id}/findings").json()
    assert body["summary"]["by_ai_verdict"] == {"LIKELY_GREENWASHING": 4, "NEEDS_EVIDENCE": 6}
    first = body["items"][0]
    assert first["ai_verdict"] == "LIKELY_GREENWASHING"
    assert first["ai_suggestion"].startswith("제품 포장재")
    assert first["ai_evidence_needed"] == ["재생 소재 사용 비율 산정 자료"]


def test_ai_failure_keeps_rule_based_results(client: TestClient, company_id: int, sample_pdf: bytes) -> None:
    client.app.state.reviewer_factory = lambda: FakeReviewer(fail=True)

    job_id = upload_and_analyze(client, company_id, sample_pdf)
    job = client.get(f"/api/analysis-jobs/{job_id}").json()
    assert job["status"] == "COMPLETED"
    assert job["ai_status"] == "FAILED"
    failed = next(e for e in job["events"] if e["event_type"] == "AI_FAILED")
    assert "규칙 기반 결과" in failed["message"]
    assert client.get(f"/api/analysis-jobs/{job_id}/findings").json()["summary"]["total"] == 10


def _fake_response(text: str, stop_reason: str = "end_turn"):
    return SimpleNamespace(stop_reason=stop_reason, content=[SimpleNamespace(type="text", text=text)])


class FakeClient:
    def __init__(self, response):
        self.response = response
        self.kwargs: dict = {}
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.kwargs = kwargs
        return self.response


def test_claude_reviewer_sends_structured_request_and_parses_output() -> None:
    output = {
        "reviews": [
            {
                "sentence_index": 7,
                "verdict": "LIKELY_GREENWASHING",
                "reason": "모든 제품이 100% 친환경이라는 근거가 없습니다.",
                "suggested_revision": "[기준 연도] 생산 제품 포장재의 [수치]%를 재생 소재로 전환했습니다.",
                "evidence_needed": ["재생 소재 사용 비율 산정 자료"],
            },
            {
                "sentence_index": 99,
                "verdict": "ACCEPTABLE",
                "reason": "요청하지 않은 문장",
                "suggested_revision": "",
                "evidence_needed": [],
            },
        ]
    }
    fake = FakeClient(_fake_response(json.dumps(output, ensure_ascii=False)))
    reviews = ClaudeReviewer(client=fake).review([CANDIDATE], CONTEXT)

    assert [r.sentence_index for r in reviews] == [7]  # 요청하지 않은 문장 번호는 버린다.
    assert reviews[0].verdict == "LIKELY_GREENWASHING"

    sent = fake.kwargs
    assert sent["model"] == AI_MODEL
    assert sent["betas"] == [FALLBACK_BETA]
    assert sent["fallbacks"] == "default"
    assert sent["output_config"]["format"]["type"] == "json_schema"
    assert "thinking" not in sent
    user_text = sent["messages"][0]["content"]
    assert "100% 친환경" in user_text and "절대적 표현" in user_text


@pytest.mark.parametrize(
    ("response", "code"),
    [
        (_fake_response("", stop_reason="refusal"), "AI_REFUSED"),
        (_fake_response("{}", stop_reason="max_tokens"), "AI_TRUNCATED"),
        (_fake_response("not json"), "AI_INVALID_OUTPUT"),
    ],
)
def test_claude_reviewer_reports_unusable_responses(response, code: str) -> None:
    with pytest.raises(ReviewUnavailable) as exc:
        ClaudeReviewer(client=FakeClient(response)).review([CANDIDATE], CONTEXT)
    assert exc.value.code == code


def test_build_reviewer_modes(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_PROFILE"):
        monkeypatch.delenv(name, raising=False)
    assert build_reviewer("off") is None
    assert build_reviewer("auto") is None

    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key-not-real")
    assert isinstance(build_reviewer("auto"), ClaudeReviewer)
    assert build_reviewer("off") is None
