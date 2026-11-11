import type { Answer, Area, CriteriaItem, ItemResult, View } from '../types';
import { CRITERIA } from '../data/criteria';
import { AREA_LABEL, AREA_ORDER, STATUS_LABEL, STATUS_ORDER } from '../data/surveyData';
import { Callout } from '../seed-design/ui/callout';
import { percent, summarize } from '../utils/summary';
import { CheckIcon, LeafIcon } from './icons';

interface Props {
  view: View;
  step: number;
  profileComplete: boolean;
  items: CriteriaItem[];
  answers: Record<string, Answer>;
  results: Record<string, ItemResult>;
  onJump: (step: number) => void;
}

type RowStatus = 'done' | 'current' | 'todo';

export function ProgressPanel({ view, step, profileComplete, items, answers, results, onJump }: Props) {
  const summary = summarize(CRITERIA, answers, results);
  const currentArea: Area | 'BASIC' | null = view === 'summary' ? null : step === 0 ? 'BASIC' : items[step - 1]?.area;

  const areaRows = AREA_ORDER.map((area) => {
    const areaItems = items.filter((q) => q.area === area);
    const answered = areaItems.filter((q) => results[q.id]?.status).length;
    const firstOpen = areaItems.find((q) => !results[q.id]?.status) ?? areaItems[0];
    const status: RowStatus =
      currentArea === area ? 'current' : areaItems.length > 0 && answered === areaItems.length ? 'done' : 'todo';
    return { area, answered, total: areaItems.length, status, target: items.indexOf(firstOpen) + 1 };
  });

  return (
    <aside className="side-panel" aria-label="진단 진행 현황">
      <div className="card side-card">
        <div className="side-card__title">
          <span className="side-card__icon">
            <LeafIcon size={14} />
          </span>
          <div>
            <strong>진단 진행 현황</strong>
            <span>공급망 대응 K-ESG 기초 {summary.total}개 항목</span>
          </div>
        </div>

        <div className="overall">
          <div className="overall__numbers">
            <span>진행률</span>
            <strong>{percent(summary.progressRate)}</strong>
          </div>
          <div className="progress-track progress-track--thin" aria-hidden="true">
            <div className="progress-track__bar" style={{ width: `${summary.progressRate * 100}%` }} />
          </div>
        </div>

        <ol className="area-steps">
          <li>
            <button
              type="button"
              className={`area-step is-${currentArea === 'BASIC' ? 'current' : profileComplete ? 'done' : 'todo'}`}
              onClick={() => onJump(0)}
            >
              <span className="area-step__dot">{profileComplete && currentArea !== 'BASIC' ? <CheckIcon /> : 1}</span>
              <span className="area-step__label">기업 기본정보</span>
              <span className="area-step__count">{currentArea === 'BASIC' ? '진행 중' : profileComplete ? '완료' : ''}</span>
            </button>
          </li>
          {areaRows.map((row, i) => (
            <li key={row.area}>
              <button
                type="button"
                className={`area-step is-${row.status}`}
                disabled={!profileComplete || row.total === 0}
                onClick={() => onJump(row.target)}
              >
                <span className="area-step__dot">{row.status === 'done' ? <CheckIcon /> : i + 2}</span>
                <span className="area-step__label">{AREA_LABEL[row.area]}</span>
                <span className="area-step__count">
                  {row.status === 'current' ? '진행 중 ' : ''}
                  {row.answered}/{row.total}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="card side-card">
        <div className="fulfillment">
          <span>충족률</span>
          <strong>{percent(summary.fulfillmentRate)}</strong>
          <small>확인됨 {summary.counts.CONFIRMED}개 ÷ 비적용을 뺀 {summary.total - summary.counts.NOT_APPLICABLE}개</small>
        </div>
        <ul className="status-counts">
          {STATUS_ORDER.map((s) => (
            <li key={s} className={`status-count status-count--${s}`}>
              <span>{STATUS_LABEL[s]}</span>
              <strong>{summary.counts[s]}</strong>
            </li>
          ))}
        </ul>
      </div>

      <Callout
        tone="neutral"
        title="판정 방식"
        description="질문은 대화로 보여 주고 답은 선택지와 증빙 체크로만 받습니다. 상태는 판정 기준표의 규칙으로 정하며 AI는 판정에 쓰지 않습니다."
      />
    </aside>
  );
}
