import type { Answer, CompanyProfile, Question, Readiness } from '../types';
import { AREA_LABEL, PROFILE_FIELDS, READINESS_LABEL, profileLabel } from '../data/surveyData';
import { ActionButton } from '../seed-design/ui/action-button';
import { Badge, type BadgeProps } from '../seed-design/ui/badge';
import { Callout } from '../seed-design/ui/callout';
import { buildExportPayload, summarize } from '../utils/summary';
import { AreaBadge } from './AreaBadge';

interface Props {
  profile: CompanyProfile;
  questions: Question[];
  answers: Record<string, Answer>;
  onEdit: (step: number) => void;
}

const STAT_ORDER: Readiness[] = ['READY', 'PARTIAL', 'NONE', 'UNKNOWN'];

const READINESS_TONE: Record<Readiness, NonNullable<BadgeProps['tone']>> = {
  READY: 'positive',
  PARTIAL: 'warning',
  NONE: 'critical',
  UNKNOWN: 'neutral',
};

const NEXT_ACTION: Record<Readiness, string> = {
  READY: '',
  PARTIAL: '',
  NONE: '대응 계획을 세우고 담당자를 지정해야 하는 항목입니다.',
  UNKNOWN: '담당 부서에 현황을 확인한 뒤 응답을 수정해 주세요.',
};

function describeValues(question: Question, answer: Answer | undefined) {
  if (!answer) return '-';
  const choice = question.choices.find((c) => c.id === answer.choiceId);
  const parts = (choice?.followUps ?? [])
    .map((f) => {
      const v = answer.values[f.key];
      if (!v) return null;
      if (f.kind === 'number') {
        // tCO2eq, MWh 같은 영문 단위만 띄어 쓰고 %, 건, 시간은 붙여 쓴다.
        const unit = /[A-Za-z]/.test(f.unit) ? ` ${f.unit}` : f.unit;
        return `${f.label} ${Number(v).toLocaleString('ko-KR')}${unit}`;
      }
      if (f.kind === 'evidence') return `첨부: ${v}`;
      return v;
    })
    .filter(Boolean);
  return parts.length ? parts.join(', ') : '-';
}

export function SummaryView({ profile, questions, answers, onEdit }: Props) {
  const { areas, counts, answered, total, priority } = summarize(questions, answers);

  const download = () => {
    const payload = buildExportPayload(profile, questions, answers);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'esg-lens-survey-response.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card summary" aria-labelledby="summary-title">
      <div className="summary__head">
        <div>
          <h2 id="summary-title">응답 요약</h2>
          <p>
            {answered} / {total}개 문항에 응답했습니다. 응답은 K-ESG 진단항목 기준으로 정리됩니다.
          </p>
        </div>
        <div className="summary__actions">
          <ActionButton variant="neutralWeak" size="medium" onClick={() => onEdit(1)}>
            응답 수정하기
          </ActionButton>
          <ActionButton variant="brandSolid" size="medium" onClick={download}>
            응답 데이터 내보내기
          </ActionButton>
        </div>
      </div>

      <dl className="profile-summary">
        {PROFILE_FIELDS.map((f) => (
          <div key={f.key}>
            <dt>{f.label}</dt>
            <dd>{profileLabel(f.key, profile[f.key])}</dd>
          </div>
        ))}
      </dl>

      <div className="stat-row">
        {STAT_ORDER.map((r) => (
          <div key={r} className={`stat stat--${r}`}>
            <span>{READINESS_LABEL[r]}</span>
            <strong>{counts[r]}</strong>
          </div>
        ))}
      </div>

      {areas.map(({ area, rows, answered: areaAnswered }) =>
        rows.length === 0 ? null : (
          <div className="summary-table" key={area}>
            <div className="summary-table__title">
              <AreaBadge area={area}>{AREA_LABEL[area]}</AreaBadge>
              <span>
                {areaAnswered} / {rows.length} 응답
              </span>
            </div>
            <table>
              <thead>
                <tr>
                  <th scope="col">K-ESG 연계 항목</th>
                  <th scope="col">선택한 응답</th>
                  <th scope="col">입력 수치 및 증빙</th>
                  <th scope="col">상태</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ question, choice, answer }) => (
                  <tr key={question.id}>
                    <td>
                      <button type="button" className="link" onClick={() => onEdit(questions.indexOf(question) + 1)}>
                        {question.kesgItem}
                      </button>
                    </td>
                    <td>{choice?.label ?? '미응답'}</td>
                    <td className="muted">{describeValues(question, answer)}</td>
                    <td>
                      {choice ? (
                        <Badge tone={READINESS_TONE[choice.readiness]} variant="weak">
                          {READINESS_LABEL[choice.readiness]}
                        </Badge>
                      ) : (
                        <Badge tone="neutral" variant="outline">
                          미응답
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}

      {priority.length > 0 && (
        <div className="priority">
          <strong>우선 확인이 필요한 항목 {priority.length}개</strong>
          <ul>
            {priority.map(({ question, choice }) => (
              <li key={question.id}>
                <Badge tone={READINESS_TONE[choice!.readiness]} variant="weak">
                  {READINESS_LABEL[choice!.readiness]}
                </Badge>
                <span className="priority__item">{question.kesgItem}</span>
                <span className="muted">{NEXT_ACTION[choice!.readiness]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Callout
        tone="informative"
        description="이 요약은 선택지 응답을 정리한 결과입니다. 항목별 리스크 점수와 그린워싱 의심 문장 탐지는 그린워싱 검증 메뉴의 보고서 분석에서 확인할 수 있습니다."
      />
    </section>
  );
}
