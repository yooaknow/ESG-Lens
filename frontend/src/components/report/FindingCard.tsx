import type { Finding, SourceType } from '../../api/client';
import { AI_VERDICT, CATEGORY_LABEL, RISK_LABEL, SEVERITY_LABEL, SEVERITY_TONE } from '../../data/analysisLabels';
import { Badge } from '../../seed-design/ui/badge';
import { AreaBadge } from '../AreaBadge';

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

export function FindingCard({ finding, sourceType = 'PDF' }: { finding: Finding; sourceType?: SourceType }) {
  const reasons = finding.reason.split('\n').filter(Boolean);

  return (
    <article className={`finding finding--${finding.severity}`}>
      <div className="finding__meta">
        <Badge tone={SEVERITY_TONE[finding.severity]} variant="solid">
          위험도 {SEVERITY_LABEL[finding.severity]}
        </Badge>
        <AreaBadge area={finding.category}>{CATEGORY_LABEL[finding.category]}</AreaBadge>
        <Badge tone="neutral" variant="outline">
          {sourceType === 'TEXT' ? `문단 ${finding.page}` : `${finding.page}쪽`}
        </Badge>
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

      {finding.ai_verdict ? (
        <div className="finding__ai">
          <div className="finding__ai-head">
            <span className="finding__ai-label">AI 검토</span>
            <Badge tone={AI_VERDICT[finding.ai_verdict].tone} variant="weak">
              {AI_VERDICT[finding.ai_verdict].label}
            </Badge>
          </div>
          {finding.ai_reason && <p className="finding__ai-reason">{finding.ai_reason}</p>}
          {finding.ai_suggestion && finding.ai_verdict !== 'ACCEPTABLE' && (
            <div className="revision">
              <span className="revision__label">수정 문안</span>
              <p>{finding.ai_suggestion}</p>
            </div>
          )}
          {finding.ai_evidence_needed && finding.ai_evidence_needed.length > 0 && (
            <p className="finding__evidence">준비할 자료: {finding.ai_evidence_needed.join(', ')}</p>
          )}
        </div>
      ) : (
        finding.guidance && (
          <div className="revision">
            <span className="revision__label">수정 방향</span>
            {finding.guidance.split('\n').map((g) => (
              <p key={g}>{g}</p>
            ))}
          </div>
        )
      )}

      <div className="finding__checks">
        <Badge tone={finding.has_quantitative_evidence ? 'positive' : 'warning'} variant="weak">
          {finding.has_quantitative_evidence ? '수치 또는 인증 근거 있음' : '문장 내 근거 없음'}
        </Badge>
      </div>
    </article>
  );
}
