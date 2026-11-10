import type { Answer, Area, Choice, CompanyProfile, Question, Readiness } from '../types';
import { AREA_ORDER } from '../data/surveyData';

export interface SummaryRow {
  question: Question;
  choice: Choice | null;
  answer: Answer | undefined;
}

export interface AreaSummary {
  area: Area;
  rows: SummaryRow[];
  answered: number;
}

export function findChoice(question: Question, answer: Answer | undefined): Choice | null {
  if (!answer) return null;
  return question.choices.find((c) => c.id === answer.choiceId) ?? null;
}

/** 선택지에 딸린 후속 입력값(수치, 증빙 파일)을 사람이 읽는 문장 조각으로 바꾼다. */
export function answerDetails(question: Question, answer: Answer | undefined): string[] {
  const choice = findChoice(question, answer);
  if (!answer || !choice) return [];
  return (choice.followUps ?? []).flatMap((f) => {
    const v = answer.values[f.key];
    if (!v) return [];
    if (f.kind === 'number') {
      // tCO2eq, MWh 같은 영문 단위만 띄어 쓰고 %, 건, 시간은 붙여 쓴다.
      const unit = /[A-Za-z]/.test(f.unit) ? ` ${f.unit}` : f.unit;
      return [`${f.label} ${Number(v).toLocaleString('ko-KR')}${unit}`];
    }
    if (f.kind === 'evidence') return [`첨부: ${v}`];
    return [v];
  });
}

export function summarize(questions: Question[], answers: Record<string, Answer>) {
  const areas: AreaSummary[] = AREA_ORDER.map((area) => {
    const rows = questions
      .filter((q) => q.area === area)
      .map((question) => ({ question, answer: answers[question.id], choice: findChoice(question, answers[question.id]) }));
    return { area, rows, answered: rows.filter((r) => r.choice).length };
  });

  const counts: Record<Readiness, number> = { READY: 0, PARTIAL: 0, NONE: 0, UNKNOWN: 0 };
  areas.forEach((a) => a.rows.forEach((r) => r.choice && (counts[r.choice.readiness] += 1)));

  const answered = areas.reduce((sum, a) => sum + a.answered, 0);
  const priority = areas
    .flatMap((a) => a.rows)
    .filter((r) => r.choice && (r.choice.readiness === 'NONE' || r.choice.readiness === 'UNKNOWN'));

  return { areas, counts, answered, total: questions.length, priority };
}

/** 백엔드 연동 전까지 응답을 파일로 내려받아 확인할 수 있도록 API 요청 형태로 정리한다. */
export function buildExportPayload(profile: CompanyProfile, questions: Question[], answers: Record<string, Answer>) {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    companyProfile: profile,
    responses: questions.map((q) => {
      const answer = answers[q.id];
      const choice = findChoice(q, answer);
      return {
        questionId: q.id,
        area: q.area,
        kesgItem: q.kesgItem,
        choiceId: choice?.id ?? null,
        readiness: choice?.readiness ?? null,
        values: answer?.values ?? {},
        note: answer?.note ?? '',
      };
    }),
  };
}
