import { useState, type FormEvent } from 'react';
import { ActionButton } from '../../seed-design/ui/action-button';
import { Callout } from '../../seed-design/ui/callout';
import { TextField, TextFieldInput } from '../../seed-design/ui/text-field';
import { AreaBadge } from '../AreaBadge';
import { PaperclipIcon } from '../icons';

export interface UploadValues {
  companyName: string;
  title: string;
  reportYear: number;
  file: File;
}

interface Props {
  defaultCompanyName: string;
  busy: boolean;
  error: string | null;
  onSubmit: (values: UploadValues) => void;
}

const MAX_MB = 20;
const THIS_YEAR = new Date().getFullYear();
const YEARS = [THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2, THIS_YEAR - 3];

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.ceil(bytes / 1024)}KB`;
}

export function UploadForm({ defaultCompanyName, busy, error, onSubmit }: Props) {
  const [companyName, setCompanyName] = useState(defaultCompanyName);
  const [title, setTitle] = useState('');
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
    if (!title) setTitle(picked.name.replace(/\.pdf$/i, ''));
  };

  const ready = Boolean(companyName.trim() && title.trim() && file && !busy);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!file || !ready) return;
    onSubmit({ companyName: companyName.trim(), title: title.trim(), reportYear, file });
  };

  return (
    <form className="card step-card" onSubmit={submit} aria-labelledby="upload-title">
      <div className="step-card__head">
        <AreaBadge area="E">보고서 업로드</AreaBadge>
        <span className="step-card__count">PDF, 최대 {MAX_MB}MB</span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: file ? '100%' : '0%' }} />
      </div>

      <div className="step-card__body">
        <h2 id="upload-title" className="question__text">
          검토할 ESG 보고서를
          <br />
          올려 주세요
        </h2>
        <p className="question__help">
          보고서를 문장 단위로 나누어 근거 없이 과장되거나 모호한 환경 표현을 찾고, 문장마다 위험도와 판단 이유를 보여 드립니다.
        </p>

        <div className="form-grid">
          <TextField label="기업명" value={companyName} onValueChange={({ value }) => setCompanyName(value)}>
            <TextFieldInput placeholder="예: 그린스텝테크" />
          </TextField>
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
          <div className="form-grid__wide">
            <TextField label="보고서 제목" value={title} onValueChange={({ value }) => setTitle(value)}>
              <TextFieldInput placeholder="예: 2025 지속가능경영보고서" />
            </TextField>
          </div>
        </div>

        <label className={file ? 'dropzone has-file' : 'dropzone'}>
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => pickFile(e.target.files?.[0])}
          />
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
        {(fileError || error) && <Callout tone="critical" description={fileError ?? error} />}
      </div>

      <div className="step-card__foot">
        <span className="step-card__hint">업로드한 원본 파일은 외부에 공개되지 않는 저장 공간에 보관됩니다.</span>
        <ActionButton type="submit" variant="brandSolid" size="large" disabled={!ready} loading={busy}>
          분석 요청
        </ActionButton>
      </div>
    </form>
  );
}
