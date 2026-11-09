from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

SAMPLE_PDF = Path(__file__).resolve().parent.parent / "samples" / "sample_esg_report_2025.pdf"


@pytest.fixture
def client(tmp_path: Path):
    app = create_app(Settings(data_dir=tmp_path, max_upload_mb=1, ai_review="off"))
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def company_id(client: TestClient) -> int:
    res = client.post("/api/companies", json={"name": "그린스텝테크", "industry": "MANUFACTURING"})
    assert res.status_code == 201
    return res.json()["id"]


@pytest.fixture
def sample_pdf() -> bytes:
    return SAMPLE_PDF.read_bytes()


def upload_and_analyze(client: TestClient, company_id: int, content: bytes) -> int:
    report = client.post(
        f"/api/companies/{company_id}/reports",
        files={"file": ("report.pdf", content, "application/pdf")},
        data={"title": "2025 지속가능경영보고서", "report_year": "2025"},
    ).json()
    return client.post(f"/api/reports/{report['id']}/analysis-jobs").json()["id"]
