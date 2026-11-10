import type { Readiness } from '../types';
import { READINESS_LABEL } from '../data/surveyData';
import { Badge, type BadgeProps } from '../seed-design/ui/badge';

const READINESS_TONE: Record<Readiness, NonNullable<BadgeProps['tone']>> = {
  READY: 'positive',
  PARTIAL: 'warning',
  NONE: 'critical',
  UNKNOWN: 'neutral',
};

/** 선택지에 미리 정해 둔 대응 수준(준비됨, 보완 필요, 미대응, 확인 필요)을 배지로 보여 준다. */
export function ReadinessBadge({ readiness, prefix = '' }: { readiness: Readiness; prefix?: string }) {
  return (
    <Badge tone={READINESS_TONE[readiness]} variant="weak">
      {prefix}
      {READINESS_LABEL[readiness]}
    </Badge>
  );
}
