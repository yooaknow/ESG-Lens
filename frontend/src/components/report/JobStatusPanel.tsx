import type { Job, Report } from '../../api/client';
import { RISK_LABEL, RULE_GUIDE, SEVERITY_LABEL, SEVERITY_TONE } from '../../data/analysisLabels';
import { Badge } from '../../seed-design/ui/badge';
import { Callout } from '../../seed-design/ui/callout';
import { CheckIcon, LeafIcon } from '../icons';

interface Props {
  report: Report | null;
  job: Job | null;
}

type StepState = 'done' | 'current' | 'todo' | 'failed' | 'skipped';

function time(iso: string | null | undefined) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

const STATUS_TEXT = {
  PENDING: '대기',
  PROCESSING: '처리 중',
  COMPLETED: '완료',
  FAILED: '실패',
} as const;

export function JobStatusPanel({ report, job }: Props) {
  const event = (type: string) => job?.events.find((e) => e.event_type === type);
  const aiEvent = job?.events.find((e) => e.event_type.startsWith('AI_'));
  const failed = job?.status === 'FAILED';

  const steps: Array<{ label: string; detail: string; state: StepState; at?: string }> = [
    {
      label: report?.source_type === 'TEXT' ? '문안 접수' : '보고서 업로드',
      detail: report ? (report.source_type === 'TEXT' ? `문단 ${report.page_count}개` : `${report.page_count}쪽 PDF`) : '',
      state: report ? 'done' : 'current',
      at: report?.uploaded_at,
    },
    {
      label: '분석 요청 접수',
      detail: job ? `작업 #${job.id}` : '',
      state: job ? 'done' : report ? 'current' : 'todo',
      at: job?.created_at,
    },
    {
      label: report?.source_type === 'TEXT' ? '문장 나누기' : '텍스트 추출',
      detail: event('TEXT_EXTRACTED')?.message ?? '',
      state: event('TEXT_EXTRACTED') ? 'done' : failed ? 'failed' : job ? 'current' : 'todo',
      at: event('TEXT_EXTRACTED')?.created_at,
    },
    {
      label: '의심 문장 탐지',
      detail: event('DETECTED')?.message ?? '',
      state: event('DETECTED') ? 'done' : event('TEXT_EXTRACTED') ? 'current' : 'todo',
      at: event('DETECTED')?.created_at,
    },
    {
      label: 'AI 2차 검토',
      detail: aiEvent?.message ?? '',
      state: !aiEvent
        ? event('DETECTED')
          ? 'current'
          : 'todo'
        : aiEvent.event_type === 'AI_REVIEWED'
          ? 'done'
          : 'skipped',
      at: aiEvent?.created_at,
    },
    {
      label: failed ? '분석 실패' : '분석 완료',
      detail: failed ? job?.error_message ?? '' : '',
      state: job?.status === 'COMPLETED' ? 'done' : failed ? 'failed' : 'todo',
      at: job?.finished_at ?? undefined,
    },
  ];

  return (
    <aside className="side-panel" aria-label="분석 진행 상태">
      <div className="card side-card">
        <div className="side-card__title">
          <span className="side-card__icon">
            <LeafIcon size={14} />
          </span>
          <div>
            <strong>분석 진행 상태</strong>
            <span>{job ? `작업 상태: ${STATUS_TEXT[job.status]}` : '문안을 넣으면 시작됩니다'}</span>
          </div>
        </div>
        <ol className="timeline">
          {steps.map((s) => (
            <li key={s.label} className={`timeline__item is-${s.state}`}>
              <span className="timeline__dot">{s.state === 'done' ? <CheckIcon /> : null}</span>
              <div>
                <div className="timeline__row">
                  <strong>{s.label}</strong>
                  <time>{time(s.at)}</time>
                </div>
                {s.detail && <p>{s.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="card side-card">
        <strong className="side-card__subtitle">탐지 기준</strong>
        <ul className="rule-list">
          {RULE_GUIDE.map((r) => (
            <li key={r.code}>
              <Badge tone={SEVERITY_TONE[r.base]} variant="weak">
                {SEVERITY_LABEL[r.base]}
              </Badge>
              <span>
                {RISK_LABEL[r.code]}
                <small>{r.example}</small>
              </span>
            </li>
          ))}
        </ul>
        <p className="rule-note">같은 문장에 수치나 인증 근거가 있으면 위험도를 한 단계 낮춥니다.</p>
      </div>

      <Callout
        tone="neutral"
        title="2단계 검토"
        description="규칙으로 의심 문장을 빠짐없이 찾은 뒤, AI 검토가 켜져 있으면 Solar가 문맥을 보고 위험을 3단계로 나누고 수정 문안과 준비할 증빙을 제안합니다. 원문에 없는 수치는 빈칸으로 둡니다."
      />
    </aside>
  );
}
