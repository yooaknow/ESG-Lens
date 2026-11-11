import type { Answer, CompanyProfile, CriteriaItem, ItemResult } from '../types';
import { CRITERIA, CRITERIA_VERSION } from '../data/criteria';
import { AREA_LABEL, PROFILE_FIELDS, STATUS_HELP, STATUS_LABEL, STATUS_ORDER, profileLabel } from '../data/surveyData';
import type { ServerSync } from '../hooks/useSurvey';
import { ActionButton } from '../seed-design/ui/action-button';
import { Callout } from '../seed-design/ui/callout';
import { buildPayload, percent, summarize, type ResultRow } from '../utils/summary';
import { AreaBadge } from './AreaBadge';
import { BasisBadge, StatusBadge } from './StatusBadge';

interface Props {
  profile: CompanyProfile;
  items: CriteriaItem[];
  answers: Record<string, Answer>;
  results: Record<string, ItemResult>;
  serverId: string | null;
  sync: ServerSync;
  onEdit: (step: number) => void;
}

function syncText(serverId: string | null, sync: ServerSync) {
  if (sync.state === 'error') return `서버에 저장하지 못했습니다. 응답은 이 브라우저에 임시저장되어 있습니다. (${sync.message ?? ''})`;
  if (serverId) return `서버에 저장했습니다. 응답 번호 ${serverId.slice(0, 8)}`;
  return '응답은 이 브라우저에 임시저장되어 있습니다.';
}

/**
 * 진단 결과 화면. 판정 기준표의 지표로 충족률과 진행률을 계산하고,
 * 부분확인과 미구축 항목에는 필요한 증빙과 보강 과제를, 확인필요 항목에는 담당자 확인할 일을 보여 준다.
 */
export function SummaryView({ profile, items, answers, results, serverId, sync, onEdit }: Props) {
  const summary = summarize(CRITERIA, answers, results);
  const confirmedRows = summary.areas.flatMap((a) => a.rows).filter((r) => r.result.status === 'CONFIRMED');
  const aiConfirmed = confirmedRows.filter((r) => r.result.basis === 'AI').length;
  const stepOf = (item: CriteriaItem) => items.findIndex((q) => q.id === (item.derivedFrom ?? item.id)) + 1;

  const download = () => {
    const payload = { ...buildPayload(profile, CRITERIA, answers, results), exported_at: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'esg-lens-diagnosis.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const itemLink = ({ item }: ResultRow) => (
    <button type="button" className="link" onClick={() => onEdit(stepOf(item))}>
      {item.id} {item.title}
    </button>
  );

  return (
    <section className="card summary" aria-labelledby="summary-title">
      <div className="summary__head">
        <div>
          <h2 id="summary-title">진단 결과</h2>
          <p>
            {summary.answered} / {summary.total}개 항목을 판정했습니다. 기준은 공급망 대응 K-ESG 기초 진단항목입니다. 확인됨{' '}
            {confirmedRows.length}개 중 {aiConfirmed}개는 올린 서류를 AI로 확인했고, 나머지는 체크만 한 자가 응답입니다.
          </p>
          <p className={sync.state === 'error' ? 'sync-note is-error' : 'sync-note'}>{syncText(serverId, sync)}</p>
        </div>
        <div className="summary__actions">
          <ActionButton variant="neutralWeak" size="medium" onClick={() => onEdit(1)}>
            응답 수정하기
          </ActionButton>
          <ActionButton variant="brandSolid" size="medium" onClick={download}>
            결과 내보내기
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

      <div className="kpi-row">
        <div className="kpi kpi--main">
          <span>충족률</span>
          <strong>{percent(summary.fulfillmentRate)}</strong>
          <small>
            확인됨 {summary.counts.CONFIRMED}개 ÷ (전체 {summary.total}개 − 비적용 {summary.counts.NOT_APPLICABLE}개), 그중 AI
            확인 {aiConfirmed}개
          </small>
        </div>
        <div className="kpi">
          <span>진행률</span>
          <strong>{percent(summary.progressRate)}</strong>
          <small>확인필요와 미응답을 뺀 항목 비율</small>
        </div>
      </div>

      <div className="stat-row stat-row--5">
        {STATUS_ORDER.map((s) => (
          <div key={s} className={`stat stat--${s}`} title={STATUS_HELP[s]}>
            <span>{STATUS_LABEL[s]}</span>
            <strong>{summary.counts[s]}</strong>
          </div>
        ))}
      </div>

      {summary.risks.length > 0 && (
        <Callout
          tone="critical"
          title="법 위반 위험 표시"
          description={summary.risks.map((r) => `${r.item.id} ${r.item.title}: ${r.result.risk}`).join(' ')}
        />
      )}

      {summary.tasks.length > 0 && (
        <div className="task-list">
          <strong className="task-list__title">보강 과제 {summary.tasks.length}개</strong>
          <ul>
            {summary.tasks.map((row) => (
              <li key={row.item.id}>
                <div className="task-list__head">
                  <StatusBadge status={row.result.status} />
                  {itemLink(row)}
                </div>
                {row.result.missing.length > 0 && (
                  <p>
                    <span className="task-list__label">필요한 증빙</span>
                    {row.result.missing.join(', ')}
                  </p>
                )}
                {row.result.aiNotes?.map((note) => (
                  <p key={note}>
                    <span className="task-list__label">AI 서류 검토</span>
                    {note}
                  </p>
                ))}
                <p>
                  <span className="task-list__label">확인됨 기준</span>
                  {row.item.confirmedCondition}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary.toCheck.length > 0 && (
        <div className="task-list task-list--check">
          <strong className="task-list__title">담당자 확인할 일 {summary.toCheck.length}개</strong>
          <ul>
            {summary.toCheck.map((row) => (
              <li key={row.item.id}>
                <div className="task-list__head">
                  <StatusBadge status={row.result.status} />
                  {itemLink(row)}
                </div>
                <p>{row.item.question || row.result.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {summary.areas.map(({ area, rows, answered }) => (
        <div className="summary-table" key={area}>
          <div className="summary-table__title">
            <AreaBadge area={area}>{AREA_LABEL[area]}</AreaBadge>
            <span>
              {answered} / {rows.length} 판정
            </span>
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">진단항목</th>
                <th scope="col">답</th>
                <th scope="col">상태</th>
                <th scope="col">판정 이유와 다음 단계</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const { item, answer, result } = row;
                const choice = item.choices.find((c) => c.id === answer?.choiceId);
                return (
                  <tr key={item.id}>
                    <td>{itemLink(row)}</td>
                    <td>{choice?.label ?? (item.derivedFrom ? `${item.derivedFrom} 응답으로 판정` : '미응답')}</td>
                    <td>
                      <span className="status-cell">
                        <StatusBadge status={result.status} />
                        {result.status === 'CONFIRMED' && <BasisBadge basis={result.basis} />}
                      </span>
                    </td>
                    <td className="muted">
                      {result.reason || '아직 답하지 않았습니다.'}
                      {result.level && <span className="result-level"> {result.level}</span>}
                      {result.naReason && <span className="result-sub">비적용 사유: {result.naReason}</span>}
                      {result.status && result.status !== 'NOT_APPLICABLE' && (
                        <span className="result-sub">보강 과제: {item.improvement}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}

      <Callout
        tone="informative"
        description={`판정 기준표 ${CRITERIA_VERSION}의 규칙으로 정한 결과입니다. 서류 5종(전기 및 가스 고지서, 작업환경측정 결과보고서, 소방 자체점검 결과보고서, 취업규칙, 윤리규범)은 파일을 올리면 AI가 요건과 대조하고, 반영한 결과만 판정에 씁니다. 그 밖의 증빙은 체크한 대로 믿는 자가 응답입니다. 원청에 낼 문안은 문안 검사 메뉴에서 과장 표현을 점검할 수 있습니다.`}
      />
    </section>
  );
}
