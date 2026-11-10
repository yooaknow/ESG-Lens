import type { FollowUp } from '../types';
import { TextField, TextFieldInput } from '../seed-design/ui/text-field';
import { PaperclipIcon } from './icons';

interface Props {
  idPrefix: string;
  field: FollowUp;
  value: string;
  onChange: (v: string) => void;
}

/** 선택지를 고른 뒤에만 나타나는 정해진 입력칸(수치, 짧은 글, 증빙 파일). */
export function FollowUpField({ idPrefix, field, value, onChange }: Props) {
  if (field.kind === 'evidence') {
    return (
      <div className="follow-up">
        <span className="follow-up__label">{field.label}</span>
        <div className="file-field">
          <label className="file-button">
            <PaperclipIcon /> 파일 선택
            <input
              type="file"
              className="sr-only"
              accept={field.accept ?? '.pdf,.xlsx,.xls,.hwp,.hwpx,.png,.jpg'}
              onChange={(e) => onChange(e.target.files?.[0]?.name ?? '')}
            />
          </label>
          <span className={value ? 'file-field__name has-file' : 'file-field__name'}>{value || '선택된 파일 없음'}</span>
        </div>
      </div>
    );
  }

  const isNumber = field.kind === 'number';
  return (
    <TextField
      label={field.label}
      suffix={isNumber ? field.unit : undefined}
      value={value}
      onValueChange={({ value: next }) => onChange(isNumber ? next.replace(/[^\d.]/g, '') : next)}
    >
      <TextFieldInput
        id={`${idPrefix}-${field.key}`}
        inputMode={isNumber ? 'decimal' : undefined}
        placeholder={field.placeholder}
      />
    </TextField>
  );
}
