import type { Finding } from '../../api/client';
import { CATEGORY_LABEL, RISK_LABEL, SEVERITY_LABEL } from '../../data/analysisLabels';

/** 문장에서 탐지된 표현 위치를 찾아 겹치는 구간을 합친 뒤 강조 표시한다. */
function highlight(sentence: string, terms: string[]) {
  const ranges: Array<[number, number]> = [];
  for (const term of terms) {
    let from = 0;
    while (term && (from = sentence.indexOf(term, from)) !== -1) {
      ranges.push([from, from + term.length]);
      from += term.length;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }

  const parts: Array<{ text: string; mark: boolean }> = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({ text: sentence.slice(cursor, start), mark: false });
    parts.push({ text: sentence.slice(start, end), mark: true });
    cursor = end;
  }
  if (cursor < sentence.length) parts.push({ text: sentence.slice(cursor), mark: false });
  return parts;
}

export function FindingCard({ finding }: { finding: Finding }) {
  const reasons = finding.reason.split('\n').filter(Boolean);

  return (
    <article className={`finding finding--${finding.severity}`}>
      <div className="finding__meta">
        <span className={`severity severity--${finding.severity}`}>위험도 {SEVERITY_LABEL[finding.severity]}</span>
        <span className={`area-badge area-badge--${finding.category === 'ETC' ? 'basic' : finding.category}`}>
          {CATEGORY_LABEL[finding.category]}
        </span>
        <span className="finding__page">{finding.page}쪽</span>
        <span className="finding__types">{finding.risk_types.map((t) => RISK_LABEL[t] ?? t).join(', ')}</span>
      </div>

      <p className="finding__sentence">
        {highlight(finding.sentence, finding.matched_terms).map((part, i) =>
          part.mark ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>,
        )}
      </p>

      <ul className="finding__reasons">
        {reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      <div className="finding__checks">
        <span className={finding.has_quantitative_evidence ? 'check check--ok' : 'check check--warn'}>
          {finding.has_quantitative_evidence ? '수치 또는 인증 근거 있음' : '문장 내 근거 없음'}
        </span>
        <span className="check">외부 자료 교차 검증 전</span>
      </div>
    </article>
  );
}
