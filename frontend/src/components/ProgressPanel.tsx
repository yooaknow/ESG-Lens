import type { Answer, Area, Question, View } from '../types';
import { AREA_LABEL, AREA_ORDER } from '../data/surveyData';
import { Badge } from '../seed-design/ui/badge';
import { Callout } from '../seed-design/ui/callout';
import { CheckIcon, LeafIcon } from './icons';

interface Props {
  view: View;
  step: number;
  profileComplete: boolean;
  questions: Question[];
  excluded: Question[];
  answers: Record<string, Answer>;
  onJump: (step: number) => void;
}

type Status = 'done' | 'current' | 'todo';

export function ProgressPanel({ view, step, profileComplete, questions, excluded, answers, onJump }: Props) {
  const answeredTotal = questions.filter((q) => answers[q.id]).length;
  const percent = questions.length ? Math.round((answeredTotal / questions.length) * 100) : 0;
  const currentArea: Area | 'BASIC' | null = view === 'summary' ? null : step === 0 ? 'BASIC' : questions[step - 1]?.area;

  const areaRows = AREA_ORDER.map((area) => {
    const areaQuestions = questions.filter((q) => q.area === area);
    const answered = areaQuestions.filter((q) => answers[q.id]).length;
    const firstOpen = areaQuestions.find((q) => !answers[q.id]) ?? areaQuestions[0];
    const status: Status =
      currentArea === area ? 'current' : areaQuestions.length > 0 && answered === areaQuestions.length ? 'done' : 'todo';
    return { area, answered, total: areaQuestions.length, status, target: questions.indexOf(firstOpen) + 1 };
  });

  const branchNotes = [
    ...questions.filter((q) => q.appliesTo).map((q) => ({ included: true, q })),
    ...excluded.map((q) => ({ included: false, q })),
  ];

  return (
    <aside className="side-panel" aria-label="진단 진행 현황">
      <div className="card side-card">
        <div className="side-card__title">
          <span className="side-card__icon">
            <LeafIcon size={14} />
          </span>
          <div>
            <strong>진단 진행 현황</strong>
            <span>선택지 응답 기준</span>
          </div>
        </div>

        <div className="overall">
          <div className="overall__numbers">
            <span>전체 응답</span>
            <strong>
              {answeredTotal} / {questions.length}
            </strong>
          </div>
          <div className="progress-track progress-track--thin" aria-hidden="true">
            <div className="progress-track__bar" style={{ width: `${percent}%` }} />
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

      {profileComplete && branchNotes.length > 0 && (
        <div className="card side-card">
          <strong className="side-card__subtitle">기본정보에 따른 문항 분기</strong>
          <ul className="branch-list">
            {branchNotes.map(({ included, q }) => (
              <li key={q.id} className={included ? 'is-included' : 'is-excluded'}>
                <Badge tone={included ? 'positive' : 'neutral'} variant="weak">
                  {included ? '포함' : '제외'}
                </Badge>
                <span>
                  {q.topic}
                  <small>{q.appliesTo?.label}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Callout
        tone="neutral"
        title="응답 처리 방식"
        description="질문은 대화 형식으로 보여 주지만 답은 선택지로만 받습니다. 선택지마다 K-ESG 진단항목과 대응 수준이 미리 정해져 있어 같은 상황이면 같은 결과가 나옵니다. AI는 응답 해석에 쓰지 않습니다."
      />
    </aside>
  );
}
