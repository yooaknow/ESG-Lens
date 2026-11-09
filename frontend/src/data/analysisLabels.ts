import type { AiVerdict, Category, Severity } from '../api/client';
import type { BadgeProps } from '../seed-design/ui/badge';

export const AI_VERDICT: Record<AiVerdict, { label: string; tone: NonNullable<BadgeProps['tone']> }> = {
  LIKELY_GREENWASHING: { label: '그린워싱 가능성 높음', tone: 'critical' },
  NEEDS_EVIDENCE: { label: '근거 보완 필요', tone: 'warning' },
  ACCEPTABLE: { label: '표현 적절', tone: 'positive' },
};

/** 위험도를 SEED Badge 색조로 나타낸다. */
export const SEVERITY_TONE: Record<Severity, NonNullable<BadgeProps['tone']>> = {
  HIGH: 'critical',
  MEDIUM: 'warning',
  LOW: 'neutral',
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  HIGH: '높음',
  MEDIUM: '보통',
  LOW: '낮음',
};

export const CATEGORY_LABEL: Record<Category, string> = {
  E: '환경',
  S: '사회',
  G: '지배구조',
  ETC: '기타',
};

export const RISK_LABEL: Record<string, string> = {
  ABSOLUTE: '절대적 표현',
  SUPERLATIVE: '과장 및 최상급 표현',
  OFFSET: '상쇄 의존 주장',
  FUTURE: '불분명한 장기 약속',
  VAGUE: '모호한 표현',
};

export const RULE_GUIDE = [
  { code: 'ABSOLUTE', example: '100% 친환경, 무공해, 폐수 제로', base: 'HIGH' as Severity },
  { code: 'SUPERLATIVE', example: '업계 최초, 국내 유일, 독보적', base: 'MEDIUM' as Severity },
  { code: 'OFFSET', example: '배출권 구매로 탄소중립', base: 'MEDIUM' as Severity },
  { code: 'FUTURE', example: '2050년까지 탄소중립 달성', base: 'MEDIUM' as Severity },
  { code: 'VAGUE', example: '친환경 기업, 지속가능한 경영', base: 'MEDIUM' as Severity },
];
