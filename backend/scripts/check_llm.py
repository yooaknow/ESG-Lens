"""LLM(Solar) 연결 확인. 예시 문장 두 개를 실제로 보내 검토 결과와 걸린 시간을 보여 준다.

사용법: backend 폴더에서 `python scripts/check_llm.py`
API 키는 backend/.env 또는 환경변수 UPSTAGE_API_KEY에서 읽고, 화면에는 출력하지 않는다.
"""

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.config import Settings  # noqa: E402  (.env를 먼저 읽는다)
from app.services.ai_review import ReviewCandidate, ReviewContext, ReviewUnavailable, build_reviewer  # noqa: E402

SAMPLES = [
    ReviewCandidate(1, 1, "당사의 모든 제품은 100% 친환경 소재로 만들어집니다.", "E", ("ABSOLUTE",), ("100% 친환경",)),
    ReviewCandidate(2, 2, "2050년까지 탄소중립을 달성하겠습니다.", "E", ("FUTURE",), ("2050년까지 탄소중립",)),
]
CONTEXT = ReviewContext(company_name="연결 확인용 가상 기업", industry="AUTO_PARTS", report_title="연결 확인", report_year=2026)


def main() -> int:
    # Windows 터미널(Git Bash 등)에서 한글이 깨지지 않도록 출력 인코딩을 맞춘다.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    settings = Settings()
    reviewer = build_reviewer("on" if settings.ai_review.lower() != "off" else "off")
    if reviewer is None:
        print("AI 검토가 꺼져 있습니다(ESG_LENS_AI_REVIEW=off).")
        return 1
    if not getattr(reviewer, "api_key", None):
        print("API 키가 없습니다. backend/.env에 UPSTAGE_API_KEY를 넣었는지 확인해 주세요.")
        return 1

    print(f"모델 {reviewer.model}에 예시 문장 {len(SAMPLES)}개를 보냅니다...")
    started = time.perf_counter()
    try:
        reviews = reviewer.review(SAMPLES, CONTEXT)
    except ReviewUnavailable as exc:
        print(f"연결 실패 [{exc.code}] {exc.message}")
        return 1
    elapsed = time.perf_counter() - started

    for review in reviews:
        print(f"\n문장 {review.sentence_index}: {review.verdict}")
        print(f"  이유: {review.reason}")
        print(f"  수정 문안: {review.suggested_revision}")
        print(f"  준비할 증빙: {', '.join(review.evidence_needed) or '-'}")
    print(f"\n연결 성공: {len(reviews)}건 응답, {elapsed:.1f}초 걸림")
    return 0 if len(reviews) == len(SAMPLES) else 1


if __name__ == "__main__":
    sys.exit(main())
