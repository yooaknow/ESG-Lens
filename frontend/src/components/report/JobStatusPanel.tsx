import type { Job, Report } from '../../api/client';
import { RISK_LABEL, RULE_GUIDE, SEVERITY_LABEL } from '../../data/analysisLabels';
import { CheckIcon, InfoIcon, LeafIcon } from '../icons';

interface Props {
  report: Report | null;
  job: Job | null;
}

type StepState = 'done' | 'current' | 'todo' | 'failed';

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
  const failed = job?.status === 'FAILED';

  const steps: Array<{ label: string; detail: string; state: StepState; at?: string }> = [
    { label: '보고서 업로드', detail: report ? `${report.page_count}쪽 PDF` : '', state: report ? 'done' : 'current', at: report?.uploaded_at },
    {
      label: '분석 요청 접수',
      detail: job ? `작업 #${job.id}` : '',
      state: job ? 'done' : report ? 'current' : 'todo',
      at: job?.created_at,
    },
    {
      label: '텍스트 추출',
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
            <span>{job ? `작업 상태: ${STATUS_TEXT[job.status]}` : '보고서를 올리면 시작됩니다'}</span>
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
              <span className={`severity severity--${r.base}`}>{SEVERITY_LABEL[r.base]}</span>
              <span>
                {RISK_LABEL[r.code]}
                <small>{r.example}</small>
              </span>
            </li>
          ))}
        </ul>
        <p className="rule-note">같은 문장에 수치나 인증 근거가 있으면 위험도를 한 단계 낮춥니다.</p>
      </div>

      <div className="notice">
        <InfoIcon />
        <p>현재는 규칙 기반 1차 탐지입니다. 기업 공시, 뉴스, 제재 이력과의 교차 검증은 다음 단계에서 연결됩니다.</p>
      </div>
    </aside>
  );
}
