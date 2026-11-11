import json
import re
from collections.abc import Callable

import httpx
import pytest
from fastapi.testclient import TestClient

from app.services.ai_review import (
    DEFAULT_BASE_URL,
    DEFAULT_MODEL,
    MAX_BATCH,
    REVIEW_SCHEMA,
    SYSTEM_PROMPT,
    ReviewCandidate,
    ReviewContext,
    ReviewUnavailable,
    SentenceReview,
    SolarReviewer,
    build_reviewer,
)
from tests.conftest import upload_and_analyze

TEST_KEY = "test-key-not-real"
CONTEXT = ReviewContext(company_name="그린스텝테크", industry="MANUFACTURING", report_title="2025 보고서", report_year=2025)
CANDIDATE = ReviewCandidate(
    sentence_index=7,
    page=2,
    sentence="당사의 모든 제품은 100% 친환경 소재로 만들어집니다.",
    category="E",
    risk_types=("ABSOLUTE", "VAGUE"),
    matched_terms=("100% 친환경",),
)
GOOD_REVIEW = {
    "sentence_index": 7,
    "verdict": "LIKELY_GREENWASHING",
    "reason": "모든 제품이 100% 친환경이라는 근거가 없습니다.",
    "suggested_revision": "[기준 연도] 생산 제품 포장재의 [수치]%를 재생 소재로 전환했습니다.",
    "evidence_needed": ["재생 소재 사용 비율 산정 자료"],
}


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


# ---- SolarReviewer: httpx.MockTransport로 Upstage API 응답을 흉내 낸다 ----


def _completion(content: str | None, finish_reason: str = "stop", **message_extra) -> dict:
    return {
        "id": "chatcmpl-test",
        "object": "chat.completion",
        "model": "solar-pro4-260806",
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": content, **message_extra},
                "finish_reason": finish_reason,
            }
        ],
    }


def _reviews_json(*reviews: dict) -> str:
    return json.dumps({"reviews": list(reviews)}, ensure_ascii=False)


def _make_reviewer(handler: Callable[[httpx.Request], httpx.Response], **kwargs) -> SolarReviewer:
    kwargs.setdefault("api_key", TEST_KEY)
    client = httpx.Client(transport=httpx.MockTransport(handler))
    return SolarReviewer(client=client, retry_backoff=0, **kwargs)


def test_solar_reviewer_sends_structured_request_and_parses_output() -> None:
    requests: list[httpx.Request] = []
    extra = {**GOOD_REVIEW, "sentence_index": 99, "verdict": "ACCEPTABLE", "reason": "요청하지 않은 문장"}

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_completion(_reviews_json(GOOD_REVIEW, extra), reasoning="생각한 과정"))

    reviews = _make_reviewer(handler).review([CANDIDATE], CONTEXT)

    assert [r.sentence_index for r in reviews] == [7]  # 요청하지 않은 문장 번호는 버린다.
    assert reviews[0].verdict == "LIKELY_GREENWASHING"
    assert reviews[0].evidence_needed == ["재생 소재 사용 비율 산정 자료"]

    assert len(requests) == 1
    request = requests[0]
    assert request.method == "POST"
    assert str(request.url) == "https://api.upstage.ai/v1/chat/completions"
    assert request.headers["Authorization"] == f"Bearer {TEST_KEY}"

    body = json.loads(request.content)
    assert body["model"] == DEFAULT_MODEL == "solar-pro4"
    # 기본은 추론을 끄고 temperature 0으로 같은 문장에 같은 판정이 나오게 한다.
    assert "reasoning_effort" not in body
    assert body["temperature"] == 0
    assert body["response_format"] == {
        "type": "json_schema",
        "json_schema": {"name": "sentence_reviews", "strict": True, "schema": REVIEW_SCHEMA},
    }
    system, user = body["messages"]
    assert system == {"role": "system", "content": SYSTEM_PROMPT}
    assert user["role"] == "user"
    assert "100% 친환경" in user["content"] and "절대적 표현" in user["content"]
    assert "그린스텝테크" in user["content"]


def test_solar_reviewer_uses_custom_base_url_and_model() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_completion(_reviews_json(GOOD_REVIEW)))

    reviewer = _make_reviewer(handler, base_url="https://llm.example.test/v1/", model="solar-mini4", reasoning_effort="")
    assert reviewer.model == "solar-mini4"
    reviewer.review([CANDIDATE], CONTEXT)

    assert str(requests[0].url) == "https://llm.example.test/v1/chat/completions"
    body = json.loads(requests[0].content)
    assert body["model"] == "solar-mini4"
    assert "reasoning_effort" not in body  # 빈 값이면 추론 강도를 보내지 않는다.


def test_solar_reviewer_can_turn_on_reasoning_and_drop_temperature() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_completion(_reviews_json(GOOD_REVIEW)))

    _make_reviewer(handler, reasoning_effort="medium", temperature=None).review([CANDIDATE], CONTEXT)

    body = json.loads(requests[0].content)
    assert body["reasoning_effort"] == "medium"
    assert "temperature" not in body


def test_solar_reviewer_splits_candidates_into_batches() -> None:
    candidates = [
        ReviewCandidate(sentence_index=i, page=1, sentence=f"문장 {i}", category="E", risk_types=("VAGUE",), matched_terms=())
        for i in range(MAX_BATCH + 5)
    ]
    batch_sizes: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        content = json.loads(request.content)["messages"][1]["content"]
        indexes = [int(m) for m in re.findall(r'"sentence_index": (\d+)', content)]
        batch_sizes.append(len(indexes))
        reviews = [{**GOOD_REVIEW, "sentence_index": i, "verdict": "NEEDS_EVIDENCE"} for i in indexes]
        return httpx.Response(200, json=_completion(_reviews_json(*reviews)))

    reviews = _make_reviewer(handler).review(candidates, CONTEXT)

    assert batch_sizes == [MAX_BATCH, 5]
    assert [r.sentence_index for r in reviews] == list(range(MAX_BATCH + 5))


@pytest.mark.parametrize(
    ("status", "code"),
    [
        (401, "AI_AUTH"),
        (403, "AI_AUTH"),
        (429, "AI_RATE_LIMITED"),
        (400, "AI_API_ERROR"),
        (500, "AI_API_ERROR"),
    ],
)
def test_solar_reviewer_maps_http_errors(status: int, code: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"error": {"message": "test error"}})

    with pytest.raises(ReviewUnavailable) as exc:
        _make_reviewer(handler).review([CANDIDATE], CONTEXT)
    assert exc.value.code == code
    if code == "AI_API_ERROR":
        assert f"HTTP {status}" in exc.value.message


def test_solar_reviewer_retries_rate_limit_and_server_errors() -> None:
    statuses = iter([429, 503])
    calls: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(1)
        status = next(statuses, 200)
        if status != 200:
            return httpx.Response(status)
        return httpx.Response(200, json=_completion(_reviews_json(GOOD_REVIEW)))

    reviews = _make_reviewer(handler).review([CANDIDATE], CONTEXT)
    assert len(calls) == 3
    assert [r.sentence_index for r in reviews] == [7]


def test_solar_reviewer_gives_up_after_retries() -> None:
    calls: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(1)
        return httpx.Response(429)

    with pytest.raises(ReviewUnavailable) as exc:
        _make_reviewer(handler, max_retries=2).review([CANDIDATE], CONTEXT)
    assert exc.value.code == "AI_RATE_LIMITED"
    assert len(calls) == 3


@pytest.mark.parametrize("error", [httpx.ConnectError("연결 실패"), httpx.ReadTimeout("시간 초과")])
def test_solar_reviewer_maps_connection_errors(error: Exception) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise error

    with pytest.raises(ReviewUnavailable) as exc:
        _make_reviewer(handler).review([CANDIDATE], CONTEXT)
    assert exc.value.code == "AI_CONNECTION"


@pytest.mark.parametrize(
    ("response", "code"),
    [
        (httpx.Response(200, json=_completion("{}", finish_reason="length")), "AI_TRUNCATED"),
        (httpx.Response(200, json=_completion(None, refusal="검토할 수 없습니다.")), "AI_REFUSED"),
        (httpx.Response(200, json=_completion(None, finish_reason="content_filter")), "AI_REFUSED"),
        (httpx.Response(200, json=_completion("")), "AI_EMPTY"),
        (httpx.Response(200, json=_completion(None)), "AI_EMPTY"),
        (httpx.Response(200, json=_completion("not json")), "AI_INVALID_OUTPUT"),
        (
            httpx.Response(200, json=_completion(_reviews_json({**GOOD_REVIEW, "verdict": "MAYBE"}))),
            "AI_INVALID_OUTPUT",
        ),
        (httpx.Response(200, json={"choices": []}), "AI_INVALID_OUTPUT"),
        (httpx.Response(200, text="<html>gateway</html>"), "AI_INVALID_OUTPUT"),
    ],
)
def test_solar_reviewer_reports_unusable_responses(response: httpx.Response, code: str) -> None:
    with pytest.raises(ReviewUnavailable) as exc:
        _make_reviewer(lambda request: response).review([CANDIDATE], CONTEXT)
    assert exc.value.code == code


def test_solar_reviewer_without_api_key_does_not_call_api() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("API 키가 없으면 요청을 보내지 않아야 합니다.")

    with pytest.raises(ReviewUnavailable) as exc:
        _make_reviewer(handler, api_key=None).review([CANDIDATE], CONTEXT)
    assert exc.value.code == "AI_AUTH"


LLM_ENV = (
    "UPSTAGE_API_KEY",
    "ESG_LENS_LLM_API_KEY",
    "ESG_LENS_LLM_BASE_URL",
    "ESG_LENS_LLM_MODEL",
    "ESG_LENS_LLM_REASONING_EFFORT",
    "ESG_LENS_LLM_TEMPERATURE",
)


@pytest.fixture
def clean_llm_env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    for name in LLM_ENV:
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_build_reviewer_modes_without_key(clean_llm_env: pytest.MonkeyPatch) -> None:
    assert build_reviewer("off") is None
    assert build_reviewer("auto") is None
    assert build_reviewer("AUTO") is None

    # on이면 키가 없어도 검토기를 만들고, 검토할 때 AI_AUTH로 실패해 규칙 기반 결과로 넘어간다.
    reviewer = build_reviewer("on")
    assert isinstance(reviewer, SolarReviewer)
    assert reviewer.api_key is None


def test_build_reviewer_reads_upstage_key_and_defaults(clean_llm_env: pytest.MonkeyPatch) -> None:
    clean_llm_env.setenv("UPSTAGE_API_KEY", TEST_KEY)

    reviewer = build_reviewer("auto")
    assert isinstance(reviewer, SolarReviewer)
    assert reviewer.api_key == TEST_KEY
    assert reviewer.base_url == DEFAULT_BASE_URL == "https://api.upstage.ai/v1"
    assert reviewer.model == DEFAULT_MODEL
    assert reviewer.reasoning_effort is None
    assert reviewer.temperature == 0
    assert build_reviewer("off") is None


def test_build_reviewer_reads_generic_llm_env(clean_llm_env: pytest.MonkeyPatch) -> None:
    clean_llm_env.setenv("ESG_LENS_LLM_API_KEY", "generic-key-not-real")
    clean_llm_env.setenv("ESG_LENS_LLM_BASE_URL", "https://llm.example.test/v1")
    clean_llm_env.setenv("ESG_LENS_LLM_MODEL", "solar-mini4")
    clean_llm_env.setenv("ESG_LENS_LLM_REASONING_EFFORT", "")
    clean_llm_env.setenv("ESG_LENS_LLM_TEMPERATURE", "0.3")

    reviewer = build_reviewer("auto")
    assert isinstance(reviewer, SolarReviewer)
    assert reviewer.api_key == "generic-key-not-real"
    assert reviewer.base_url == "https://llm.example.test/v1"
    assert reviewer.model == "solar-mini4"
    assert reviewer.reasoning_effort is None
    assert reviewer.temperature == 0.3


def test_build_reviewer_reasoning_and_temperature_env(clean_llm_env: pytest.MonkeyPatch) -> None:
    clean_llm_env.setenv("UPSTAGE_API_KEY", TEST_KEY)
    clean_llm_env.setenv("ESG_LENS_LLM_REASONING_EFFORT", "low")
    clean_llm_env.setenv("ESG_LENS_LLM_TEMPERATURE", "")
    reviewer = build_reviewer("auto")
    assert reviewer.reasoning_effort == "low"
    assert reviewer.temperature is None  # 빈 값이면 보내지 않는다

    clean_llm_env.setenv("ESG_LENS_LLM_TEMPERATURE", "숫자 아님")
    assert build_reviewer("auto").temperature == 0
