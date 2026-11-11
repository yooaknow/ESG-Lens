"""공급망 ESG 자가진단 응답의 요약 지표 계산.

판정 기준표의 정의를 따른다.
- 충족률(fulfillment_rate) = 확인됨 ÷ (전체 - 비적용). 비적용을 빼고 나면 문항이 없을 때는 null
- 진행률(progress_rate) = (답한 문항 - 확인 필요) ÷ 전체. 확인 필요와 미응답을 뺀 비율
"""

from collections import Counter

from ..schemas import SURVEY_STATUSES, SurveyItemResult, SurveySummary


def summarize(results: list[SurveyItemResult]) -> SurveySummary:
    total = len(results)
    counter = Counter(r.status for r in results if r.status is not None)
    counts = {status: counter[status] for status in SURVEY_STATUSES}
    answered = sum(counts.values())

    applicable = total - counts["NOT_APPLICABLE"]
    fulfillment = round(counts["CONFIRMED"] / applicable, 4) if applicable > 0 else None
    progress = round((answered - counts["NEEDS_CHECK"]) / total, 4) if total > 0 else 0.0
    return SurveySummary(
        total=total,
        answered=answered,
        counts=counts,
        fulfillment_rate=fulfillment,
        progress_rate=progress,
    )
