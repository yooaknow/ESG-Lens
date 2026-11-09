import { useState } from 'react';
import type { Category, FindingsResponse, Job, Report, Severity } from '../../api/client';
import { CATEGORY_LABEL, SEVERITY_LABEL } from '../../data/analysisLabels';
import { FindingCard } from './FindingCard';

interface Props {
  report: Report | null;
  job: Job;
  findings: FindingsResponse;
  onReset: () => void;
}

const SEVERITIES: Severity[] = ['HIGH', 'MEDIUM', 'LOW'];
const CATEGORIES: Category[] = ['E', 'S', 'G', 'ETC'];

export function FindingsView({ report, job, findings, onReset }: Props) {
  const [severity, setSeverity] = useState<Severity | 'ALL'>('ALL');
  const [category, setCategory] = useState<Category | 'ALL'>('ALL');
  const { summary } = findings;

  const items = findings.items.filter(
    (f) => (severity === 'ALL' || f.severity === severity) && (category === 'ALL' || f.category === category),
  );

  return (
    <section className="card summary" aria-labelledby="result-title">
      <div className="summary__head">
        <div>
          <h2 id="result-title">{findings.report_title}</h2>
          <p>
            {report ? `${report.original_filename}, ${report.page_count}쪽, ` : ''}문장 {findings.sentence_count}개 분석
          </p>
        </div>
        <div className="summary__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onReset}>
            다른 보고서 분석하기
          </button>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat">
          <span>의심 문장</span>
          <strong>{summary.total}</strong>
        </div>
        {SEVERITIES.map((s) => (
          <div key={s} className={`stat stat--sev-${s}`}>
            <span>위험도 {SEVERITY_LABEL[s]}</span>
            <strong>{summary.by_severity[s] ?? 0}</strong>
          </div>
        ))}
      </div>

      <div className="filters" role="group" aria-label="결과 필터">
        <div className="filter-group">
          <span className="filter-group__label">위험도</span>
          {(['ALL', ...SEVERITIES] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={severity === s ? 'chip chip--sm is-selected' : 'chip chip--sm'}
              aria-pressed={severity === s}
              onClick={() => setSeverity(s)}
            >
              {s === 'ALL' ? '전체' : SEVERITY_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="filter-group">
          <span className="filter-group__label">영역</span>
          {(['ALL', ...CATEGORIES] as const).map((c) => (
            <button
              key={c}
              type="button"
              className={category === c ? 'chip chip--sm is-selected' : 'chip chip--sm'}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
            >
              {c === 'ALL' ? '전체' : `${CATEGORY_LABEL[c]} ${summary.by_category[c] ?? 0}`}
            </button>
          ))}
        </div>
      </div>

      <div className="finding-list">
        {items.length === 0 ? (
          <p className="muted">조건에 맞는 문장이 없습니다.</p>
        ) : (
          items.map((f) => <FindingCard key={f.id} finding={f} />)
        )}
      </div>

      <p className="footnote">
        ※ 규칙 기반 1차 탐지 결과입니다({job.detector_version}). 공시 데이터, 뉴스, 제재 이력과의 교차 검증과 AI 판별은 다음 단계에서 추가됩니다.
      </p>
    </section>
  );
}
