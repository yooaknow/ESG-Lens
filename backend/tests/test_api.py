import io

from fastapi.testclient import TestClient
from pypdf import PdfWriter


def upload(client: TestClient, company_id: int, content: bytes, filename: str = "report.pdf"):
    return client.post(
        f"/api/companies/{company_id}/reports",
        files={"file": (filename, content, "application/pdf")},
        data={"title": "2025 지속가능경영보고서", "report_year": "2025"},
    )


def blank_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_upload_analyze_and_read_findings(client: TestClient, company_id: int, sample_pdf: bytes) -> None:
    res = upload(client, company_id, sample_pdf)
    assert res.status_code == 201
    report = res.json()
    assert report["page_count"] == 3
    assert report["source_type"] == "PDF"

    res = client.post(f"/api/reports/{report['id']}/analysis-jobs")
    assert res.status_code == 202
    job_id = res.json()["id"]

    # TestClient는 응답을 돌려준 뒤 백그라운드 작업까지 실행하므로 바로 완료 상태를 확인할 수 있다.
    job = client.get(f"/api/analysis-jobs/{job_id}").json()
    assert job["status"] == "COMPLETED"
    assert job["sentence_count"] == 17
    assert job["finding_count"] == 10
    assert [e["event_type"] for e in job["events"]] == ["STARTED", "TEXT_EXTRACTED", "DETECTED", "AI_SKIPPED", "COMPLETED"]
    assert job["ai_status"] == "SKIPPED"
    assert job["events"][1]["message"] == "3쪽에서 문장 17개를 추출했습니다."
    assert job["events"][-1]["message"] == "분석이 완료되었습니다."

    body = client.get(f"/api/analysis-jobs/{job_id}/findings").json()
    assert body["source_type"] == "PDF"
    assert body["summary"] == {
        "total": 10,
        "by_severity": {"MEDIUM": 5, "HIGH": 4, "LOW": 1},
        "by_category": {"E": 7, "ETC": 1, "S": 1, "G": 1},
        "by_ai_verdict": {},
    }
    first = body["items"][0]
    assert first["severity"] == "HIGH"
    assert first["page"] == 2
    assert first["verification_status"] == "NOT_CHECKED"
    assert first["guidance"]
    assert first["ai_verdict"] is None

    high_only = client.get(f"/api/analysis-jobs/{job_id}/findings", params={"severity": "HIGH"}).json()
    assert len(high_only["items"]) == 4

    history = client.get(f"/api/companies/{company_id}/reports").json()
    assert history[0]["latest_job"]["status"] == "COMPLETED"


def test_reanalysis_keeps_previous_job(client: TestClient, company_id: int, sample_pdf: bytes) -> None:
    report_id = upload(client, company_id, sample_pdf).json()["id"]
    first = client.post(f"/api/reports/{report_id}/analysis-jobs").json()["id"]
    second = client.post(f"/api/reports/{report_id}/analysis-jobs").json()["id"]
    assert first != second
    assert client.get(f"/api/analysis-jobs/{first}/findings").json()["summary"]["total"] == 10


def test_rejects_non_pdf(client: TestClient, company_id: int) -> None:
    res = upload(client, company_id, b"hello", filename="report.txt")
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "INVALID_FILE_TYPE"

    res = upload(client, company_id, b"not a pdf at all", filename="fake.pdf")
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "INVALID_FILE_TYPE"


def test_rejects_too_large_file(client: TestClient, company_id: int) -> None:
    res = upload(client, company_id, b"%PDF-" + b"0" * (1024 * 1024 + 1))
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "FILE_TOO_LARGE"


def test_scanned_pdf_fails_with_reason(client: TestClient, company_id: int) -> None:
    report_id = upload(client, company_id, blank_pdf()).json()["id"]
    job_id = client.post(f"/api/reports/{report_id}/analysis-jobs").json()["id"]
    job = client.get(f"/api/analysis-jobs/{job_id}").json()
    assert job["status"] == "FAILED"
    assert job["error_code"] == "NO_TEXT"

    res = client.get(f"/api/analysis-jobs/{job_id}/findings")
    assert res.status_code == 409


def test_not_found_errors(client: TestClient) -> None:
    assert client.get("/api/companies/999").json()["error"]["code"] == "COMPANY_NOT_FOUND"
    assert client.post("/api/reports/999/analysis-jobs").status_code == 404
    assert client.get("/api/analysis-jobs/999").status_code == 404
