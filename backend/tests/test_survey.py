from datetime import datetime

import pytest
from fastapi.testclient import TestClient

CRITERIA = "supply-chain-kesg-basic-25-v1"
PROFILE = {"industry": "AUTO_PARTS", "employees": "FROM_30_TO_49", "listing": "UNLISTED", "client": "DOMESTIC_AUTO"}


def results_with(**counts: int) -> list[dict]:
    """상태별 개수만큼 판정을 만들고, 25문항에서 남은 문항은 미응답(null)으로 채운다."""
    statuses = [status for status, n in counts.items() for _ in range(n)]
    statuses += [None] * (25 - len(statuses))
    return [{"item_id": f"Q-{i + 1}", "status": s, "reason": "근거 문서 확인" if s else ""} for i, s in enumerate(statuses)]


def payload(results: list[dict] | None = None) -> dict:
    return {
        "criteria_version": CRITERIA,
        "profile": PROFILE,
        "answers": {
            "E-1-3": {"choice_id": "documented", "checks": ["policy"], "facts": [], "extra": None, "values": {}, "note": ""},
        },
        "results": results if results is not None else results_with(CONFIRMED=5, PARTIAL=3, NOT_BUILT=2, NOT_APPLICABLE=1, NEEDS_CHECK=1),
    }


def test_create_get_update_round_trip(client: TestClient) -> None:
    res = client.post("/api/survey-responses", json=payload())
    assert res.status_code == 201
    created = res.json()
    response_id = created["id"]
    assert len(response_id) == 32 and int(response_id, 16) >= 0
    assert created["criteria_version"] == CRITERIA
    assert created["profile"] == PROFILE
    assert created["answers"]["E-1-3"] == {
        "choice_id": "documented",
        "checks": ["policy"],
        "facts": [],
        "extra": None,
        "values": {},
        "note": "",
        "evidence": {},
    }
    assert created["results"][0] == {"item_id": "Q-1", "status": "CONFIRMED", "reason": "근거 문서 확인"}
    assert created["results"][-1] == {"item_id": "Q-25", "status": None, "reason": ""}
    assert created["created_at"].endswith("Z") or created["created_at"].endswith("+00:00")
    assert created["summary"] == {
        "total": 25,
        "answered": 12,
        "counts": {"CONFIRMED": 5, "PARTIAL": 3, "NOT_BUILT": 2, "NOT_APPLICABLE": 1, "NEEDS_CHECK": 1},
        "fulfillment_rate": 0.2083,
        "progress_rate": 0.44,
    }

    fetched = client.get(f"/api/survey-responses/{response_id}")
    assert fetched.status_code == 200
    assert fetched.json() == {**created, "created_at": fetched.json()["created_at"], "updated_at": fetched.json()["updated_at"]}

    # PUT은 본문 전체를 바꾼다. 빠진 답변은 남지 않는다.
    updated_body = payload(results_with(CONFIRMED=10, PARTIAL=5))
    updated_body["answers"] = {"S-2-1": {"choice_id": "partial", "values": {"ratio": "40"}, "note": "협력사 교육 일부 진행"}}
    res = client.put(f"/api/survey-responses/{response_id}", json=updated_body)
    assert res.status_code == 200
    updated = res.json()
    assert updated["id"] == response_id
    assert list(updated["answers"]) == ["S-2-1"]
    assert updated["answers"]["S-2-1"]["checks"] == []
    assert updated["answers"]["S-2-1"]["values"] == {"ratio": "40"}
    assert updated["summary"]["answered"] == 15
    assert updated["summary"]["fulfillment_rate"] == 0.4
    assert updated["summary"]["progress_rate"] == 0.6
    assert datetime.fromisoformat(updated["created_at"]) == datetime.fromisoformat(created["created_at"])
    assert datetime.fromisoformat(updated["updated_at"]) >= datetime.fromisoformat(created["updated_at"])

    assert client.get(f"/api/survey-responses/{response_id}").json()["summary"] == updated["summary"]


@pytest.mark.parametrize(
    ("results", "expected"),
    [
        (
            results_with(NOT_APPLICABLE=25),
            {"answered": 25, "fulfillment_rate": None, "progress_rate": 1.0},
        ),
        (
            results_with(CONFIRMED=3, NEEDS_CHECK=6),
            {"answered": 9, "fulfillment_rate": 0.12, "progress_rate": 0.12},
        ),
        (
            results_with(),
            {"answered": 0, "fulfillment_rate": 0.0, "progress_rate": 0.0},
        ),
        (
            [],
            {"answered": 0, "fulfillment_rate": None, "progress_rate": 0.0},
        ),
    ],
)
def test_summary_math(client: TestClient, results: list[dict], expected: dict) -> None:
    summary = client.post("/api/survey-responses", json=payload(results)).json()["summary"]
    assert summary["total"] == len(results)
    assert set(summary["counts"]) == {"CONFIRMED", "PARTIAL", "NOT_BUILT", "NOT_APPLICABLE", "NEEDS_CHECK"}
    assert {k: summary[k] for k in expected} == expected


def test_not_found(client: TestClient) -> None:
    missing = "0" * 32
    for res in (
        client.get(f"/api/survey-responses/{missing}"),
        client.put(f"/api/survey-responses/{missing}", json=payload()),
    ):
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "SURVEY_RESPONSE_NOT_FOUND"


def test_rejects_invalid_body(client: TestClient) -> None:
    bad_status = payload([{"item_id": "E-1-3", "status": "DONE", "reason": ""}])
    assert client.post("/api/survey-responses", json=bad_status).status_code == 422

    too_long_note = payload()
    too_long_note["answers"]["E-1-3"]["note"] = "가" * 1001
    assert client.post("/api/survey-responses", json=too_long_note).status_code == 422

    too_many_profile_keys = payload()
    too_many_profile_keys["profile"] = {f"k{i}": "v" for i in range(11)}
    assert client.post("/api/survey-responses", json=too_many_profile_keys).status_code == 422

    assert client.post("/api/survey-responses", json={**payload(), "criteria_version": ""}).status_code == 422


def test_cors_allows_put(client: TestClient) -> None:
    res = client.options(
        "/api/survey-responses/abc",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "PUT"},
    )
    assert res.status_code == 200
    assert "PUT" in res.headers["access-control-allow-methods"]


def test_answer_keeps_evidence_review_refs(client: TestClient) -> None:
    body = payload()
    body["answers"]["E-3-2"] = {
        "choice_id": "measured",
        "checks": ["bills"],
        "evidence": {"bills": {"review_id": "a" * 32, "verdict": "PARTIAL", "applied": True}},
    }
    created = client.post("/api/survey-responses", json=body).json()
    expected = {"bills": {"review_id": "a" * 32, "verdict": "PARTIAL", "applied": True}}
    assert created["answers"]["E-3-2"]["evidence"] == expected
    assert created["answers"]["E-1-3"]["evidence"] == {}

    fetched = client.get(f"/api/survey-responses/{created['id']}").json()
    assert fetched["answers"]["E-3-2"]["evidence"] == expected

    # verdict와 applied는 생략할 수 있다.
    body["answers"]["E-3-2"]["evidence"] = {"bills": {"review_id": "b" * 32}}
    updated = client.put(f"/api/survey-responses/{created['id']}", json=body).json()
    assert updated["answers"]["E-3-2"]["evidence"] == {"bills": {"review_id": "b" * 32, "verdict": None, "applied": False}}


def test_rejects_invalid_evidence_ref(client: TestClient) -> None:
    for ref in ({"review_id": ""}, {"review_id": "a" * 33}, {"review_id": "a", "verdict": "x" * 21}, {"verdict": "MET"}):
        body = payload()
        body["answers"]["E-3-2"] = {"evidence": {"bills": ref}}
        assert client.post("/api/survey-responses", json=body).status_code == 422

    too_many = payload()
    too_many["answers"]["E-3-2"] = {"evidence": {f"c{i}": {"review_id": "a"} for i in range(21)}}
    assert client.post("/api/survey-responses", json=too_many).status_code == 422
