/**
 * 판정 기준표의 규칙으로 항목별 상태를 정한다. AI는 쓰지 않는다.
 *
 * 1. 1차 선택지가 상태를 바로 정하면 그대로 쓴다. (예: ‘말로만 있어요’ → 부분확인)
 * 2. 사실 확인 질문(설비, 물질, 작업)에서 모두 해당 없으면 비적용으로 정하고 사유를 남긴다.
 *    사용자가 비적용을 직접 고를 수는 없다.
 * 3. 그 밖에는 갖고 있다고 체크한 증빙으로 정한다.
 *    필수 증빙을 모두 갖추면 확인됨, 일부만 있으면 부분확인, 하나도 없으면 항목별로 정한 상태다.
 */
import type { Answer, CompanyProfile, CriteriaItem, ItemResult, Status } from '../types';
import { STATUS_AS, hasThirtyOrMore } from '../data/surveyData';

export const NONE_FACT = 'none';

const pending = (itemId: string): ItemResult => ({ itemId, status: null, reason: '', missing: [] });

const requiredLabels = (item: CriteriaItem) => item.checks.filter((c) => c.required).map((c) => c.label);

function levelText(item: CriteriaItem, answer: Answer): string | undefined {
  const parts: string[] = [];
  const injured = Number(answer.values.injured);
  const workers = Number(answer.values.workers);
  if (answer.values.injured && answer.values.workers && workers > 0) {
    parts.push(`재해율 ${((injured / workers) * 100).toFixed(2)}%`);
  }
  if (item.numbers?.some((n) => n.key === 'years') && answer.values.years) {
    parts.push(`기록 ${answer.values.years}년`);
  }
  return parts.length ? parts.join(', ') : undefined;
}

function evaluateParts(item: CriteriaItem, answer: Answer): Omit<ItemResult, 'itemId'> {
  const checked = new Set(answer.checks);
  const notes: string[] = [];
  const missing: string[] = [];
  const statuses: Status[] = [];

  for (const part of item.parts ?? []) {
    if (part.notApplicableWhen === answer.choiceId) {
      notes.push(`${part.label}은 비적용(${part.naReason})`);
      continue;
    }
    const partChecks = item.checks.filter((c) => c.part === part.id);
    const have = partChecks.filter((c) => checked.has(c.id));
    let status: Status;
    if (part.mode === 'any') {
      status = have.length ? 'CONFIRMED' : 'NOT_BUILT';
      if (!have.length) missing.push(partChecks.map((c) => c.label).join(' 또는 '));
    } else {
      status = have.length === partChecks.length ? 'CONFIRMED' : have.length ? 'PARTIAL' : 'NOT_BUILT';
      missing.push(...partChecks.filter((c) => !checked.has(c.id)).map((c) => c.label));
    }
    statuses.push(status);
    notes.push(`${part.label}은 ${STATUS_AS[status].replace(/으?로$/, '')}`);
  }

  const status: Status = statuses.every((s) => s === 'CONFIRMED')
    ? 'CONFIRMED'
    : statuses.every((s) => s === 'NOT_BUILT')
      ? 'NOT_BUILT'
      : 'PARTIAL';
  return { status, reason: `하위 항목을 따로 판정했습니다: ${notes.join(', ')}.`, missing };
}

function evaluateChecks(item: CriteriaItem, answer: Answer, choiceLabel: string): Omit<ItemResult, 'itemId'> {
  if (item.parts) return evaluateParts(item, answer);

  const checked = new Set(answer.checks);
  const required = item.checks.filter((c) => c.required);
  const missing = required.filter((c) => !checked.has(c.id)).map((c) => c.label);

  if (missing.length === 0) {
    const bonus = item.bonus && checked.has(item.bonus.check) ? ` ${item.bonus.text}` : '';
    return { status: 'CONFIRMED', reason: `필수 증빙을 모두 갖춰 확인됨으로 판정했습니다.${bonus}`, missing: [] };
  }

  const pool = item.partialIf ?? item.checks.map((c) => c.id);
  if (pool.some((id) => checked.has(id))) {
    return { status: 'PARTIAL', reason: '필수 증빙 일부가 빠져 부분확인으로 판정했습니다.', missing };
  }
  if (item.noneChecked === 'PARTIAL') {
    return {
      status: 'PARTIAL',
      reason: `‘${choiceLabel}’라고 답했지만 필수 증빙이 없어 부분확인으로 판정했습니다.`,
      missing,
    };
  }
  return { status: 'NOT_BUILT', reason: '필수 증빙이 없어 미구축으로 판정했습니다.', missing };
}

function judgeAsked(item: CriteriaItem, answer: Answer | undefined, profile: CompanyProfile): ItemResult {
  const choice = item.choices.find((c) => c.id === answer?.choiceId);
  if (!answer || !choice) return pending(item.id);
  const level = levelText(item, answer);
  const withLevel = (result: Omit<ItemResult, 'itemId'>): ItemResult => ({ itemId: item.id, ...result, level });

  // 1차 선택지가 바로 정하는 상태가 있어도, 추가 질문의 답(예: 주 52시간 초과)이 더 엄격하면 그쪽을 따른다.
  if (item.extra && item.extra.appliesTo.includes(choice.id)) {
    const extra = item.extra.choices.find((c) => c.id === answer.extra);
    if (!extra) return pending(item.id);
    if (extra.status) {
      return withLevel({
        status: extra.status,
        reason: `추가 질문에 ‘${extra.label}’라고 답해 ${STATUS_AS[extra.status]} 판정했습니다.`,
        missing: extra.status === 'NEEDS_CHECK' ? [] : requiredLabels(item),
        risk: extra.risk,
      });
    }
  }

  const { outcome } = choice;
  if (outcome.kind === 'status') {
    const risk = choice.risk && (!choice.riskWhenEmployees30 || hasThirtyOrMore(profile)) ? choice.risk : undefined;
    const tail = outcome.status === 'NEEDS_CHECK' ? ' 담당자에게 확인한 뒤 답을 바꿔 주세요.' : '';
    return withLevel({
      status: outcome.status,
      reason: `‘${choice.label}’를 골라 ${STATUS_AS[outcome.status]} 판정했습니다.${tail}`,
      missing: outcome.status === 'NEEDS_CHECK' ? [] : requiredLabels(item),
      risk,
    });
  }

  if (outcome.kind === 'factCheck' && item.factCheck) {
    const facts = answer.facts ?? [];
    if (!facts.length) return pending(item.id);
    if (facts.includes(NONE_FACT)) {
      return withLevel({
        status: 'NOT_APPLICABLE',
        reason: '확인 질문에서 모두 해당 없다고 답해 비적용으로 판정했습니다.',
        missing: [],
        naReason: item.factCheck.naReason,
      });
    }
    const present = item.factCheck.options
      .filter((o) => facts.includes(o.id))
      .map((o) => o.label)
      .join(', ');
    if (item.factCheck.ifPresent === 'NOT_BUILT') {
      return withLevel({
        status: 'NOT_BUILT',
        reason: `확인 질문에서 ${present}이(가) 있다고 답해 관리 대상이지만, 관리 기록이 없어 미구축으로 판정했습니다.`,
        missing: requiredLabels(item),
      });
    }
    return withLevel(evaluateChecks(item, answer, choice.label));
  }

  return withLevel(evaluateChecks(item, answer, choice.label));
}

function judgeDerived(item: CriteriaItem, base: ItemResult): ItemResult {
  if (!base.status) return pending(item.id);
  const detail: Record<Status, string> = {
    CONFIRMED: '에너지 사용량과 생산량이 있어 배출계수를 곱해 배출량을 산정할 수 있습니다.',
    PARTIAL: '에너지 사용량 기록이 일부라 배출량도 일부만 산정할 수 있습니다.',
    NOT_BUILT: '에너지 사용량 기록이 없어 배출량을 산정할 수 없습니다.',
    NOT_APPLICABLE: '',
    NEEDS_CHECK: '에너지 사용량부터 확인해야 합니다.',
  };
  return {
    itemId: item.id,
    status: base.status,
    reason: `${item.derivedFrom} 에너지 사용량 응답을 따라 판정했습니다. ${detail[base.status]}`,
    missing: base.status === 'CONFIRMED' || base.status === 'NEEDS_CHECK' ? [] : ['배출량 산정의 바탕이 되는 에너지 사용량 기록'],
  };
}

/** 모든 항목을 판정한다. 다른 항목의 답을 따르는 항목은 바탕 항목을 먼저 판정한 뒤 정한다. */
export function judgeAll(
  items: CriteriaItem[],
  answers: Record<string, Answer>,
  profile: CompanyProfile,
): Record<string, ItemResult> {
  const results: Record<string, ItemResult> = {};
  for (const item of items) {
    if (!item.derivedFrom) results[item.id] = judgeAsked(item, answers[item.id], profile);
  }
  for (const item of items) {
    if (item.derivedFrom) results[item.id] = judgeDerived(item, results[item.derivedFrom] ?? pending(item.derivedFrom));
  }
  return results;
}

/** 선택지를 골랐을 때 증빙 체크를 보여 줄지. 사실 확인에서 해당 항목이 있으면 증빙을 묻는 경우도 포함한다. */
export function needsEvidence(item: CriteriaItem, answer: Answer | undefined): boolean {
  const choice = item.choices.find((c) => c.id === answer?.choiceId);
  if (!choice) return false;
  if (choice.outcome.kind === 'evaluate') return true;
  if (choice.outcome.kind === 'factCheck' && item.factCheck?.ifPresent === 'evaluate') {
    const facts = answer?.facts ?? [];
    return facts.length > 0 && !facts.includes(NONE_FACT);
  }
  return false;
}
