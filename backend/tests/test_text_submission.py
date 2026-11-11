import sqlite3
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.pdf_text import split_paragraphs

SAMPLE_TEXT = """
당사의 모든 제품은 100% 친환경 소재로 만들어집니다.

- 2024년 사업장 전력 사용량은 전년보다 8% 줄었습니다.
- 업계 최고 수준의 안전 관리 체계를 갖추고 있습니다. 협력사 안전 교육을 매년 실시합니다.
"""


def submit(client: TestClient, company_id: int, text: str, title: str = "고객사 ESG 설문 답변"):
    return client.post(f"/api/companies/{company_id}/text-submissions", json={"title": title, "text": text})


def test_text_submission_runs_same_analysis(client: TestClient, company_id: int) -> None:
    res = submit(client, company_id, SAMPLE_TEXT, title="  고객사 ESG 설문 답변  ")
    assert res.status_code == 201
    report = res.json()
    assert report["source_type"] == "TEXT"
    assert report["title"] == "고객사 ESG 설문 답변"
    assert report["original_filename"] == ""
    assert report["page_count"] == 3
    assert report["file_size"] == len(SAMPLE_TEXT.strip().encode("utf-8"))
    assert report["report_year"] == date.today().year
    assert report["latest_job"] is None

    res = client.post(f"/api/reports/{report['id']}/analysis-jobs")
    assert res.status_code == 202
    job = client.get(f"/api/analysis-jobs/{res.json()['id']}").json()
    assert job["status"] == "COMPLETED"
    assert job["sentence_count"] == 4
    assert job["finding_count"] == 2
    events = {e["event_type"]: e["message"] for e in job["events"]}
    assert list(events) == ["STARTED", "TEXT_EXTRACTED", "DETECTED", "AI_SKIPPED", "COMPLETED"]
    assert events["TEXT_EXTRACTED"] == "문단 3개에서 문장 4개를 나눴습니다."
    assert events["COMPLETED"] == "분석이 완료되었습니다."

    body = client.get(f"/api/analysis-jobs/{job['id']}/findings").json()
    assert body["source_type"] == "TEXT"
    assert body["report_title"] == "고객사 ESG 설문 답변"
    first, second = body["items"]
    assert first["sentence"] == "당사의 모든 제품은 100% 친환경 소재로 만들어집니다."
    assert first["risk_type"] == "ABSOLUTE"
    assert first["severity"] == "HIGH"
    assert first["page"] == 1
    # 글머리 기호는 떼고, 문단 번호는 빈 줄을 빼고 센다.
    assert second["sentence"] == "업계 최고 수준의 안전 관리 체계를 갖추고 있습니다."
    assert second["risk_type"] == "SUPERLATIVE"
    assert second["page"] == 3

    history = client.get(f"/api/companies/{company_id}/reports").json()
    assert history[0]["source_type"] == "TEXT"
    assert history[0]["latest_job"]["status"] == "COMPLETED"


def test_text_submission_length_errors(client: TestClient, company_id: int) -> None:
    for text in ("", "   \n  ", "짧은 문안입니다", "짧음\n짧음\n짧음\n짧음"):
        res = submit(client, company_id, text)
        assert res.status_code == 400, text
        assert res.json()["error"]["code"] == "TEXT_TOO_SHORT"

    res = submit(client, company_id, "가" * 20_001)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "TEXT_TOO_LONG"

    # 앞뒤 공백은 길이에 넣지 않는다.
    assert submit(client, company_id, "  " + "가" * 20_000 + "\n\n").status_code == 201

    assert submit(client, company_id, SAMPLE_TEXT, title="   ").status_code == 422
    assert submit(client, 999, SAMPLE_TEXT).json()["error"]["code"] == "COMPANY_NOT_FOUND"


def test_split_paragraphs_handles_bullets_and_line_breaks() -> None:
    text = "1) 친환경 포장재 도입\r\n\r\n•   재생에너지   사용 확대\n① 협력사 교육 실시\n-\n두 문장입니다. 이어지는 문장입니다."
    assert split_paragraphs(text) == [
        "친환경 포장재 도입",
        "재생에너지 사용 확대",
        "협력사 교육 실시",
        "두 문장입니다. 이어지는 문장입니다.",
    ]


OLD_SCHEMA = """
CREATE TABLE company (
    id INTEGER NOT NULL, name VARCHAR(100) NOT NULL, industry VARCHAR(30), listing VARCHAR(20),
    employees VARCHAR(30), created_at DATETIME NOT NULL, PRIMARY KEY (id)
);
CREATE TABLE report (
    id INTEGER NOT NULL, company_id INTEGER NOT NULL, title VARCHAR(200) NOT NULL, report_year INTEGER NOT NULL,
    original_filename VARCHAR(255) NOT NULL, stored_path VARCHAR(500) NOT NULL, file_size INTEGER NOT NULL,
    page_count INTEGER NOT NULL, uploaded_at DATETIME NOT NULL, PRIMARY KEY (id),
    FOREIGN KEY(company_id) REFERENCES company (id) ON DELETE CASCADE
);
INSERT INTO company VALUES (1, '그린스텝테크', 'MANUFACTURING', NULL, NULL, '2025-11-01 00:00:00');
INSERT INTO report VALUES (1, 1, '2024 보고서', 2024, 'old.pdf', 'old.pdf', 1000, 3, '2025-11-01 00:00:00');
"""


def report_columns(db_path: Path) -> dict[str, tuple]:
    with sqlite3.connect(db_path) as conn:
        # (이름, 형식, NOT NULL 여부, 기본값)
        return {row[1]: (row[2], row[3], row[4]) for row in conn.execute("PRAGMA table_info(report)")}


def test_startup_adds_new_columns_to_old_database(tmp_path: Path, sample_pdf: bytes) -> None:
    db_path = tmp_path / "esg_lens.db"
    with sqlite3.connect(db_path) as conn:
        conn.executescript(OLD_SCHEMA)
    before = report_columns(db_path)
    assert "source_type" not in before

    settings = Settings(data_dir=tmp_path, ai_review="off")
    with TestClient(create_app(settings)) as client:
        old_report = client.get("/api/companies/1/reports").json()[0]
        assert old_report["source_type"] == "PDF"
        assert old_report["title"] == "2024 보고서"

        # 새 열과 새 테이블이 모두 쓰이는지 확인한다.
        assert submit(client, 1, SAMPLE_TEXT).status_code == 201
        assert client.post(
            "/api/companies/1/reports",
            files={"file": ("report.pdf", sample_pdf, "application/pdf")},
            data={"title": "2025 보고서", "report_year": "2025"},
        ).json()["source_type"] == "PDF"
        assert client.post("/api/survey-responses", json={"criteria_version": "v1"}).status_code == 201

    after = report_columns(db_path)
    assert after["source_type"] == ("VARCHAR(10)", 1, "'PDF'")
    assert after["source_text"] == ("TEXT", 0, None)
    # 기존 열은 그대로 둔다.
    assert {name: after[name] for name in before} == before

    # 다시 시작해도 같은 열을 또 더하지 않는다.
    with TestClient(create_app(settings)) as client:
        assert len(client.get("/api/companies/1/reports").json()) == 3
    assert report_columns(db_path) == after
