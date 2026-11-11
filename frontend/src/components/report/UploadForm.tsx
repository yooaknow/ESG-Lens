import { useState, type FormEvent } from 'react';
import { ActionButton } from '../../seed-design/ui/action-button';
import { Callout } from '../../seed-design/ui/callout';
import { ChipLabel, RadioChipItem, RadioChipRoot } from '../../seed-design/ui/chip';
import { TextField, TextFieldInput, TextFieldTextarea } from '../../seed-design/ui/text-field';
import { AreaBadge } from '../AreaBadge';
import { PaperclipIcon } from '../icons';

export type UploadValues =
  | { mode: 'TEXT'; companyName: string; title: string; text: string }
  | { mode: 'PDF'; companyName: string; title: string; reportYear: number; file: File };

interface Props {
  defaultCompanyName: string;
  busy: boolean;
  error: string | null;
  onSubmit: (values: UploadValues) => void;
}

const MAX_MB = 20;
const MAX_TEXT = 20000;
const MIN_TEXT = 10;
const THIS_YEAR = new Date().getFullYear();
const YEARS = [THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2, THIS_YEAR - 3];

/** 시연과 첫 사용자를 위한 예시. 원청 서면진단 답변에 자주 나오는 과장 표현을 담았다. */
const SAMPLE_TEXT = [
  '당사의 모든 제품은 100% 친환경 소재로 만들어집니다.',
  '당사는 업계 최고 수준의 환경 관리 체계를 갖추고 있습니다.',
  '2050년까지 탄소중립을 달성하겠습니다.',
  '작년에 공장 조명 120개를 LED로 교체해 전기 사용량을 전년보다 8% 줄였습니다.',
].join('\n');

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.ceil(bytes / 1024)}KB`;
}

/**
 * 문안 검사 입력. 2차 협력사는 보고서를 거의 내지 않으므로 원청에 낼 답변과 ESG 소개 문구를
 * 붙여넣는 방식을 기본으로 하고, 보고서 PDF 업로드는 그대로 남겨 둔다.
 */
export function UploadForm({ defaultCompanyName, busy, error, onSubmit }: Props) {
  const [mode, setMode] = useState<'TEXT' | 'PDF'>('TEXT');
  const [companyName, setCompanyName] = useState(defaultCompanyName);
  const [title, setTitle] = useState('원청 제출 ESG 답변 문안');
  const [text, setText] = useState('');
  const [reportYear, setReportYear] = useState(THIS_YEAR - 1);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const pickFile = (picked: File | undefined) => {
    setFileError(null);
    if (!picked) return setFile(null);
    if (!picked.name.toLowerCase().endsWith('.pdf')) {
      setFile(null);
      return setFileError('PDF 파일만 올릴 수 있습니다.');
    }
    if (picked.size > MAX_MB * 1024 * 1024) {
      setFile(null);
      return setFileError(`${MAX_MB}MB 이하의 파일만 올릴 수 있습니다.`);
    }
    setFile(picked);
    setTitle(picked.name.replace(/\.pdf$/i, ''));
  };

  const textLength = text.trim().length;
  const inputReady = mode === 'TEXT' ? textLength >= MIN_TEXT && textLength <= MAX_TEXT : Boolean(file);
  const ready = Boolean(companyName.trim() && title.trim() && inputReady && !busy);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    const base = { companyName: companyName.trim(), title: title.trim() };
    if (mode === 'TEXT') onSubmit({ mode, ...base, text: text.trim() });
    else if (file) onSubmit({ mode, ...base, reportYear, file });
  };

  const switchMode = (next: string) => {
    const value = next === 'PDF' ? 'PDF' : 'TEXT';
    setMode(value);
    setTitle(value === 'TEXT' ? '원청 제출 ESG 답변 문안' : (file?.name.replace(/\.pdf$/i, '') ?? ''));
  };

  return (
    <form className="card step-card" onSubmit={submit} aria-labelledby="upload-title">
      <div className="step-card__head">
        <AreaBadge area="E">{mode === 'TEXT' ? '문안 붙여넣기' : '보고서 업로드'}</AreaBadge>
        <span className="step-card__count">
          {mode === 'TEXT' ? `${textLength.toLocaleString('ko-KR')} / ${MAX_TEXT.toLocaleString('ko-KR')}자` : `PDF, 최대 ${MAX_MB}MB`}
        </span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: inputReady ? '100%' : '0%' }} />
      </div>

      <div className="step-card__body">
        <h2 id="upload-title" className="question__text">
          원청에 낼 문안을
          <br />
          제출 전에 점검하세요
        </h2>
        <p className="question__help">
          문장마다 근거 없이 과장되거나 모호한 표현을 찾아 위험도와 판단 이유, 수정 방향을 보여 드립니다. 원문에 없는 수치는 지어내지
          않고 빈칸으로 남깁니다.
        </p>

        <RadioChipRoot className="chip-group mode-switch" aria-label="입력 방식" value={mode} onValueChange={switchMode}>
          <RadioChipItem value="TEXT" variant="outlineStrong" size="medium">
            <ChipLabel>문안 붙여넣기</ChipLabel>
          </RadioChipItem>
          <RadioChipItem value="PDF" variant="outlineStrong" size="medium">
            <ChipLabel>PDF 보고서 업로드</ChipLabel>
          </RadioChipItem>
        </RadioChipRoot>

        <div className="form-grid">
          <TextField label="기업명" value={companyName} onValueChange={({ value }) => setCompanyName(value)}>
            <TextFieldInput placeholder="예: 그린스텝테크" />
          </TextField>
          {mode === 'PDF' ? (
            <label className="select-field">
              <span className="select-field__label">보고서 연도</span>
              <select className="select-field__control" value={reportYear} onChange={(e) => setReportYear(Number(e.target.value))}>
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}년
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <TextField label="문안 이름" value={title} onValueChange={({ value }) => setTitle(value)}>
              <TextFieldInput placeholder="예: 2026 서면진단 답변" />
            </TextField>
          )}
          {mode === 'PDF' && (
            <div className="form-grid__wide">
              <TextField label="보고서 제목" value={title} onValueChange={({ value }) => setTitle(value)}>
                <TextFieldInput placeholder="예: 2025 지속가능경영보고서" />
              </TextField>
            </div>
          )}
        </div>

        {mode === 'TEXT' ? (
          <div className="paste-field">
            <TextField label="검사할 문안" value={text} onValueChange={({ value }) => setText(value.slice(0, MAX_TEXT))}>
              <TextFieldTextarea
                className="paste-field__input"
                placeholder="원청 서면진단에 낼 답변이나 회사 ESG 소개 문구를 붙여넣어 주세요. 한 줄을 한 문단으로 봅니다."
              />
            </TextField>
            <button type="button" className="link chat-link" onClick={() => setText(SAMPLE_TEXT)}>
              예시 문안 넣어 보기
            </button>
          </div>
        ) : (
          <label className={file ? 'dropzone has-file' : 'dropzone'}>
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
            <span className="dropzone__icon">
              <PaperclipIcon size={20} />
            </span>
            {file ? (
              <span>
                <strong>{file.name}</strong>
                <small>{formatSize(file.size)} 선택됨, 다른 파일을 고르려면 다시 누르세요.</small>
              </span>
            ) : (
              <span>
                <strong>PDF 파일 선택</strong>
                <small>텍스트로 된 PDF를 지원합니다. 스캔 이미지 PDF는 이후 지원 예정입니다.</small>
              </span>
            )}
          </label>
        )}
        {(fileError || error) && <Callout tone="critical" description={fileError ?? error} />}
      </div>

      <div className="step-card__foot">
        <span className="step-card__hint">
          {mode === 'TEXT'
            ? `${MIN_TEXT}자 이상 붙여넣으면 검사할 수 있습니다. 붙여넣은 문안은 외부에 공개되지 않습니다.`
            : '업로드한 원본 파일은 외부에 공개되지 않는 저장 공간에 보관됩니다.'}
        </span>
        <ActionButton type="submit" variant="brandSolid" size="large" disabled={!ready} loading={busy}>
          검사 요청
        </ActionButton>
      </div>
    </form>
  );
}
