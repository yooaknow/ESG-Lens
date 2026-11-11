"""AI 증빙 검토 연결 확인. 파일을 실제로 읽고(필요하면 Document Parse) Solar로 검토한 결과와 걸린 시간을 보여 준다.

사용법: backend 폴더에서
  python scripts/check_evidence_review.py E-3-2 bills samples/evidence/electricity_bills_2025.pdf --company 그린스텝테크
  python scripts/check_evidence_review.py E-3-2 bills samples/evidence/electricity_bill_2025_01.png

API 키는 backend/.env 또는 환경변수 UPSTAGE_API_KEY에서 읽고, 화면에는 출력하지 않는다.
비용: 글자 층이 있는 PDF는 Solar 호출 한 번, 스캔 쪽과 사진은 쪽당 Document Parse 0.01달러가 더 든다.
"""

import argparse
import json
import sys
import time
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import Settings  # noqa: E402,F401  (.env를 먼저 읽는다)
from app.services.ai_review import ReviewUnavailable, api_key_from_env  # noqa: E402
from app.services.document_parse import build_document_parser  # noqa: E402
from app.services.evidence_review import build_evidence_reviewer, build_result  # noqa: E402
from app.services.evidence_specs import find_spec  # noqa: E402
from app.services.evidence_text import EvidenceTextError, StoredFile, build_documents, read_files  # noqa: E402
from app.services.pdf_text import count_pages  # noqa: E402


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("item_id")
    parser.add_argument("check_id")
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--company", default=None)
    args = parser.parse_args()

    today = date.today()
    spec = find_spec(args.item_id, args.check_id, today)
    if spec is None:
        print("지원하지 않는 증빙입니다.")
        return 1
    if not api_key_from_env():
        print("API 키가 없습니다. backend/.env에 UPSTAGE_API_KEY를 넣었는지 확인해 주세요.")
        return 1

    files = [
        StoredFile(
            no=no,
            name=path.name,
            path=path,
            kind="pdf" if path.suffix.lower() == ".pdf" else "image",
            pages=count_pages(path) if path.suffix.lower() == ".pdf" else 1,
        )
        for no, path in enumerate(args.files, start=1)
    ]
    reviewer = build_evidence_reviewer("on")
    doc_parser = build_document_parser("on")
    print(f"{spec.doc_label} 검토: 파일 {len(files)}개, 모델 {reviewer.model}")

    started = time.perf_counter()
    try:
        texts, notes = read_files(files, doc_parser)
    except EvidenceTextError as exc:
        print(f"글자 읽기 실패 [{exc.code}] {exc.message}")
        return 1
    read_seconds = time.perf_counter() - started
    for text in texts:
        print(f"  파일 {text.no} {text.name}: {text.text_source}, 글자 {text.chars:,}자")
    documents, truncated = build_documents(texts)

    started = time.perf_counter()
    try:
        answer = reviewer.review_evidence(spec, documents, today, bool(truncated))
    except ReviewUnavailable as exc:
        print(f"AI 검토 실패 [{exc.code}] {exc.message}")
        return 1
    review_seconds = time.perf_counter() - started

    result = build_result(spec, answer, args.company, notes)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    print(f"\n글자 읽기 {read_seconds:.1f}초, AI 검토 {review_seconds:.1f}초")
    return 0


if __name__ == "__main__":
    sys.exit(main())
