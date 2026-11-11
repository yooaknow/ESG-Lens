import type { Answer, Area, CompanyProfile, CriteriaItem, EvidenceVerdict, ItemResult, Status } from '../types';
import { CRITERIA_VERSION } from '../data/criteria';
import { AREA_ORDER, STATUS_ORDER } from '../data/surveyData';
import { NONE_FACT } from './judge';

export interface ResultRow {
  item: CriteriaItem;
  answer: Answer | undefined;
  result: ItemResult;
}

export interface AreaSummary {
  area: Area;
  rows: ResultRow[];
  answered: number;
}

export interface Summary {
  total: number;
  answered: number;
  counts: Record<Status, number>;
  /** 충족률 = 확인됨 ÷ (전체 − 비적용). 분모가 0이면 null */
  fulfillmentRate: number | null;
  /** 진행률 = (판정된 항목 − 확인필요) ÷ 전체. 미응답과 확인필요는 미완료로 본다 */
  progressRate: number;
  areas: AreaSummary[];
  /** 부분확인, 미구축 항목: 필요한 증빙과 보강 과제를 보여 준다 */
  tasks: ResultRow[];
  /** 확인필요 항목: 담당자 확인할 일 */
  toCheck: ResultRow[];
  risks: ResultRow[];
}

export function summarize(items: CriteriaItem[], answers: Record<string, Answer>, results: Record<string, ItemResult>): Summary {
  const rows: ResultRow[] = items.map((item) => ({ item, answer: answers[item.id], result: results[item.id] }));
  const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<Status, number>;
  rows.forEach((r) => r.result.status && (counts[r.result.status] += 1));

  const total = items.length;
  const answered = rows.filter((r) => r.result.status).length;
  const denominator = total - counts.NOT_APPLICABLE;

  return {
    total,
    answered,
    counts,
    fulfillmentRate: denominator > 0 ? counts.CONFIRMED / denominator : null,
    progressRate: total ? (answered - counts.NEEDS_CHECK) / total : 0,
    areas: AREA_ORDER.map((area) => {
      const areaRows = rows.filter((r) => r.item.area === area);
      return { area, rows: areaRows, answered: areaRows.filter((r) => r.result.status).length };
    }),
    tasks: rows
      .filter((r) => r.result.status === 'NOT_BUILT' || r.result.status === 'PARTIAL')
      .sort((a, b) => (a.result.status === b.result.status ? 0 : a.result.status === 'NOT_BUILT' ? -1 : 1)),
    toCheck: rows.filter((r) => r.result.status === 'NEEDS_CHECK'),
    risks: rows.filter((r) => r.result.risk),
  };
}

export const EVIDENCE_TAG: Record<EvidenceVerdict, string> = {
  MET: 'AI 확인',
  PARTIAL: 'AI: 일부 요건 없음',
  NOT_MET: 'AI: 요건 없음',
  WRONG_DOCUMENT: 'AI: 다른 서류',
};

export const percent = (rate: number | null) => (rate === null ? '-' : `${Math.round(rate * 100)}%`);

/** 대화 기록의 내 답 말풍선에 보여 줄 내용: 체크한 증빙, 사실 확인, 추가 질문, 숫자 입력 */
export function answerDetails(item: CriteriaItem, answer: Answer | undefined): string[] {
  if (!answer) return [];
  const lines: string[] = [];
  const facts = answer.facts ?? [];
  if (item.factCheck && facts.length) {
    lines.push(
      facts.includes(NONE_FACT)
        ? `확인: ${item.factCheck.noneLabel}`
        : `확인: ${item.factCheck.options.filter((o) => facts.includes(o.id)).map((o) => o.label).join(', ')}`,
    );
  }
  const extra = item.extra?.choices.find((c) => c.id === answer.extra);
  if (item.extra && extra && item.extra.appliesTo.includes(answer.choiceId)) lines.push(`${item.extra.text} ${extra.label}`);
  const held = item.checks
    .filter((c) => answer.checks.includes(c.id))
    .map((c) => {
      const ev = answer.evidence?.[c.id];
      if (!ev || ev.status !== 'COMPLETED' || !ev.result) return c.label;
      const tag = EVIDENCE_TAG[ev.result.verdict];
      return `${c.label}(${ev.applied ? tag : `${tag}, 미반영`})`;
    });
  if (held.length) lines.push(`있는 증빙: ${held.join(', ')}`);
  for (const field of item.numbers ?? []) {
    const v = answer.values[field.key];
    if (v) lines.push(`${field.label} ${Number(v).toLocaleString('ko-KR')}${field.unit}`);
  }
  return lines;
}

/** 서버 저장 API(/api/survey-responses)와 내보내기 파일에 쓰는 형태 */
export function buildPayload(
  profile: CompanyProfile,
  items: CriteriaItem[],
  answers: Record<string, Answer>,
  results: Record<string, ItemResult>,
) {
  return {
    criteria_version: CRITERIA_VERSION,
    profile: { ...profile } as Record<string, string | null>,
    answers: Object.fromEntries(
      Object.entries(answers).map(([id, a]) => [
        id,
        {
          choice_id: a.choiceId,
          checks: a.checks,
          facts: a.facts,
          extra: a.extra ?? null,
          values: a.values,
          note: a.note ?? '',
          evidence: Object.fromEntries(
            Object.entries(a.evidence ?? {}).map(([checkId, ev]) => [
              checkId,
              { review_id: ev.reviewId, verdict: ev.result?.verdict ?? null, applied: ev.applied },
            ]),
          ),
        },
      ]),
    ),
    results: items.map((item) => ({
      item_id: item.id,
      status: results[item.id]?.status ?? null,
      reason: results[item.id]?.reason ?? '',
    })),
  };
}

export type SurveyPayload = ReturnType<typeof buildPayload>;
