import type { EvidenceCheck, EvidenceRequirementResult, EvidenceState, EvidenceVerdict } from '../types';
import { ActionButton } from '../seed-design/ui/action-button';
import { Badge, type BadgeProps } from '../seed-design/ui/badge';
import { ProgressCircle } from '../seed-design/ui/progress-circle';
import { PaperclipIcon } from './icons';

interface Props {
  itemId: string;
  check: EvidenceCheck;
  evidence: EvidenceState | undefined;
  onUpload: (files: File[]) => void;
  onApply: (applied: boolean) => void;
  onRemove: () => void;
}

const VERDICT: Record<EvidenceVerdict, { label: string; tone: NonNullable<BadgeProps['tone']> }> = {
  MET: { label: '요건 충족', tone: 'positive' },
  PARTIAL: { label: '일부 요건 없음', tone: 'warning' },
  NOT_MET: { label: '요건 없음', tone: 'critical' },
  WRONG_DOCUMENT: { label: '다른 서류로 보임', tone: 'critical' },
};

const MARK: Record<EvidenceRequirementResult['status'], string> = { MET: '충족', NOT_MET: '없음', UNCLEAR: '불명확' };

const COMPANY: Record<string, string> = {
  MATCH: '회사명 일치',
  MISMATCH: '회사명이 다름',
  NOT_FOUND: '서류에서 회사명을 찾지 못함',
};

function FilePicker({ id, label, onUpload }: { id: string; label: string; onUpload: (files: File[]) => void }) {
  return (
    <label className="file-button file-button--small">
      <PaperclipIcon /> {label}
      <input
        id={id}
        type="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg"
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onUpload(files);
        }}
      />
    </label>
  );
}

/**
 * 증빙 하나에 서류를 올려 AI 증빙 검토를 받는 카드.
 * AI는 요건마다 서류에서 읽은 내용만 표시하고, 충족 여부는 서버 규칙이 정한다.
 * 검토 결과는 사용자가 ‘판정에 반영’을 눌러야 상태에 들어간다.
 */
export function EvidenceReview({ itemId, check, evidence, onUpload, onApply, onRemove }: Props) {
  const pickerId = `evidence-${itemId}-${check.id}`;
  const busy = evidence && (evidence.status === 'PENDING' || evidence.status === 'PROCESSING');
  const result = evidence?.status === 'COMPLETED' ? evidence.result : null;

  return (
    <div className={`evidence-review${result ? ` is-${result.verdict}` : ''}`}>
      <div className="evidence-review__head">
        <span className="evidence-review__title">
          <strong>AI 서류 확인</strong>
          <span>{check.label}</span>
        </span>
        {!evidence && <FilePicker id={pickerId} label="서류 올리기" onUpload={onUpload} />}
      </div>

      {!evidence && (
        <p className="evidence-review__hint">
          PDF나 사진을 올리면 AI가 판정 기준표의 요건과 대조합니다. 결과는 직접 반영해야 판정에 들어갑니다.
        </p>
      )}

      {busy && (
        <p className="evidence-review__status" aria-live="polite">
          <ProgressCircle size="24" tone="brand" />
          {evidence.fileNames.join(', ')} 서류를 읽고 요건을 확인하고 있습니다.
        </p>
      )}

      {evidence?.status === 'FAILED' && (
        <div className="evidence-review__error">
          <p>{evidence.errorMessage ?? 'AI 검토를 끝내지 못했습니다.'} 이 증빙은 체크한 대로 자가 응답으로 둡니다.</p>
          <div className="evidence-review__actions">
            <FilePicker id={pickerId} label="다시 올리기" onUpload={onUpload} />
            <button type="button" className="link chat-link" onClick={onRemove}>
              지우기
            </button>
          </div>
        </div>
      )}

      {evidence && result && (
        <>
          <div className="evidence-review__verdict">
            <Badge tone={VERDICT[result.verdict].tone} variant="weak">
              {VERDICT[result.verdict].label}
            </Badge>
            <span>{result.summary}</span>
          </div>
          <ul className="evidence-review__reqs">
            {result.requirements.map((r) => (
              <li key={r.id} className={`is-${r.status}`}>
                <span className="evidence-review__mark">{MARK[r.status]}</span>
                <span>
                  <strong>{r.label}</strong> {r.detail}
                  {r.location && <small> ({r.location})</small>}
                </span>
              </li>
            ))}
          </ul>
          <p className="evidence-review__meta">
            {evidence.fileNames.join(', ')}
            {result.company_match !== 'NOT_CHECKED' &&
              `, ${COMPANY[result.company_match]}${result.company_name_found ? `(${result.company_name_found})` : ''}`}
            {result.period && `, 기간 ${result.period}`}. 서류의 위조나 허위 여부는 판단하지 않습니다.
          </p>
          <div className="evidence-review__actions">
            {evidence.applied ? (
              <>
                <Badge tone="positive" variant="outline">
                  판정에 반영됨
                </Badge>
                <button type="button" className="link chat-link" onClick={() => onApply(false)}>
                  반영 취소
                </button>
              </>
            ) : (
              <ActionButton variant="brandSolid" size="small" onClick={() => onApply(true)}>
                판정에 반영
              </ActionButton>
            )}
            <FilePicker id={pickerId} label="다른 파일로 다시" onUpload={onUpload} />
          </div>
        </>
      )}
    </div>
  );
}
