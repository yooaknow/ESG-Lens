import { Badge, type BadgeProps } from '../seed-design/ui/badge';

type Tone = NonNullable<BadgeProps['tone']>;

const AREA_TONE: Record<string, Tone> = {
  E: 'positive',
  S: 'informative',
  G: 'neutral',
  ETC: 'neutral',
  BASIC: 'neutral',
};

/** ESG 영역을 SEED Badge 색조로 구분해 보여 준다. */
export function AreaBadge({ area, children }: { area: string; children: React.ReactNode }) {
  return (
    <Badge tone={AREA_TONE[area] ?? 'neutral'} variant="weak" size="large">
      {children}
    </Badge>
  );
}
