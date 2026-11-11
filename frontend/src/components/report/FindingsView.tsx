import { useState } from 'react';
import type { Category, FindingsResponse, Job, Report, Severity } from '../../api/client';
import { CATEGORY_LABEL, SEVERITY_LABEL } from '../../data/analysisLabels';
import { ActionButton } from '../../seed-design/ui/action-button';
import { Callout } from '../../seed-design/ui/callout';
import { ChipLabel, RadioChipItem, RadioChipRoot } from '../../seed-design/ui/chip';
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
  const sourceType = findings.source_type ?? report?.source_type ?? 'PDF';
  const isText = sourceType === 'TEXT';

  const items = findings.items.filter(
    (f) => (severity === 'ALL' || f.severity === severity) && (category === 'ALL' || f.category === category),
  );

  return (
    <section className="card summary" aria-labelledby="result-title">
      <div className="summary__head">
        <div>
          <h2 id="result-title">{findings.report_title}</h2>
          <p>
            {isText ? `문단 ${report?.page_count ?? '-'}개, ` : report ? `${report.original_filename}, ${report.page_count}쪽, ` : ''}문장 {findings.sentence_count}개 검사
          </p>
        </div>
        <div className="summary__actions">
          <ActionButton variant="neutralWeak" size="medium" onClick={onReset}>
            다른 문안 검사하기
          </ActionButton>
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

      <div className="filters">
        <div className="filter-group">
          <span className="filter-group__label" id="filter-severity">
            위험도
          </span>
          <RadioChipRoot
            className="chip-group"
            aria-labelledby="filter-severity"
            value={severity}
            onValueChange={(v) => setSeverity(v as Severity | 'ALL')}
          >
            {(['ALL', ...SEVERITIES] as const).map((s) => (
              <RadioChipItem key={s} value={s} variant="outlineStrong" size="medium">
                <ChipLabel>{s === 'ALL' ? '전체' : SEVERITY_LABEL[s]}</ChipLabel>
              </RadioChipItem>
            ))}
          </RadioChipRoot>
        </div>
        <div className="filter-group">
          <span className="filter-group__label" id="filter-category">
            영역
          </span>
          <RadioChipRoot
            className="chip-group"
            aria-labelledby="filter-category"
            value={category}
            onValueChange={(v) => setCategory(v as Category | 'ALL')}
          >
            {(['ALL', ...CATEGORIES] as const).map((c) => (
              <RadioChipItem key={c} value={c} variant="outlineStrong" size="medium">
                <ChipLabel>{c === 'ALL' ? '전체' : `${CATEGORY_LABEL[c]} ${summary.by_category[c] ?? 0}`}</ChipLabel>
              </RadioChipItem>
            ))}
          </RadioChipRoot>
        </div>
      </div>

      <div className="finding-list">
        {items.length === 0 ? (
          <p className="muted">조건에 맞는 문장이 없습니다.</p>
        ) : (
          items.map((f) => <FindingCard key={f.id} finding={f} sourceType={sourceType} />)
        )}
      </div>

      <Callout
        tone="informative"
        description={
          job.ai_status === 'REVIEWED'
            ? `규칙 기반 1차 탐지(${job.detector_version})와 ${job.ai_model} 2차 검토 결과입니다. AI 수정 문안의 빈칸([수치] 등)은 실제 자료로 채워 주세요.`
            : `규칙 기반 1차 탐지 결과입니다(${job.detector_version}). AI 검토는 ${job.ai_status === 'FAILED' ? '이번에 실패해' : '꺼져 있어'} 문장별 수정 방향만 표시합니다.`
        }
      />
    </section>
  );
}
