import type { Status } from '../types';
import { STATUS_LABEL } from '../data/surveyData';
import { Badge, type BadgeProps } from '../seed-design/ui/badge';

const STATUS_TONE: Record<Status, NonNullable<BadgeProps['tone']>> = {
  CONFIRMED: 'positive',
  PARTIAL: 'warning',
  NOT_BUILT: 'critical',
  NOT_APPLICABLE: 'neutral',
  NEEDS_CHECK: 'informative',
};

/** 판정 기준표의 상태 5종(확인됨, 부분확인, 미구축, 비적용, 확인필요)을 배지로 보여 준다. */
export function StatusBadge({ status, prefix = '' }: { status: Status | null; prefix?: string }) {
  if (!status) {
    return (
      <Badge tone="neutral" variant="outline">
        {prefix}판정 전
      </Badge>
    );
  }
  return (
    <Badge tone={STATUS_TONE[status]} variant={status === 'NOT_APPLICABLE' ? 'outline' : 'weak'}>
      {prefix}
      {STATUS_LABEL[status]}
    </Badge>
  );
}
