import type { Answer, FollowUp, Question } from '../types';
import { AREA_LABEL } from '../data/surveyData';
import { ActionButton } from '../seed-design/ui/action-button';
import { Badge } from '../seed-design/ui/badge';
import { RadioSelectBoxItem, RadioSelectBoxRadiomark, RadioSelectBoxRoot } from '../seed-design/ui/select-box';
import { TextField, TextFieldInput, TextFieldTextarea } from '../seed-design/ui/text-field';
import { AreaBadge } from './AreaBadge';
import { PaperclipIcon } from './icons';

interface Props {
  question: Question;
  number: number;
  total: number;
  areaIndex: number;
  areaTotal: number;
  answer: Answer | undefined;
  savedAt: string | null;
  isLast: boolean;
  onSelect: (choiceId: string) => void;
  onValue: (key: string, value: string) => void;
  onNote: (note: string) => void;
  onPrev: () => void;
  onNext: () => void;
}

function formatTime(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface FollowUpFieldProps {
  idPrefix: string;
  field: FollowUp;
  value: string;
  onChange: (v: string) => void;
}

function FollowUpField({ idPrefix, field, value, onChange }: FollowUpFieldProps) {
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

export function QuestionStep(props: Props) {
  const { question, number, total, areaIndex, areaTotal, answer, savedAt, isLast } = props;
  const selected = question.choices.find((c) => c.id === answer?.choiceId);
  const savedTime = formatTime(savedAt);

  return (
    <section className="card step-card" aria-labelledby="question-title">
      <div className="step-card__head">
        <AreaBadge area={question.area}>{AREA_LABEL[question.area]}</AreaBadge>
        <span className="step-card__count">
          {AREA_LABEL[question.area].split(' ')[0]} 문항 {areaIndex} / {areaTotal}
        </span>
        {savedTime && <span className="autosave">임시저장 {savedTime}</span>}
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: `${(number / total) * 100}%` }} />
      </div>

      <div className="step-card__body">
        <div className="question__meta">
          <Badge tone="neutral" variant="outline">K-ESG 연계 항목</Badge>
          <span className="kesg-tag__name">{question.kesgItem}</span>
          {question.appliesTo && (
            <Badge tone="warning" variant="weak">
              {question.appliesTo.label}
            </Badge>
          )}
        </div>
        <h2 id="question-title" className="question__text">
          Q{number}. {question.text}
        </h2>
        {question.help && <p className="question__help">{question.help}</p>}

        <RadioSelectBoxRoot
          className="choices"
          aria-label={question.text}
          value={answer?.choiceId ?? ''}
          onValueChange={props.onSelect}
        >
          {question.choices.map((choice) => (
            <RadioSelectBoxItem
              key={choice.id}
              value={choice.id}
              label={choice.label}
              suffix={<RadioSelectBoxRadiomark />}
              footerVisibility="when-selected"
              footer={
                choice.followUps ? (
                  <div className="choice-follow-ups">
                    {choice.followUps.map((field) => (
                      <FollowUpField
                        key={field.key}
                        idPrefix={`fu-${question.id}-${choice.id}`}
                        field={field}
                        value={answer?.choiceId === choice.id ? answer.values[field.key] ?? '' : ''}
                        onChange={(v) => props.onValue(field.key, v)}
                      />
                    ))}
                  </div>
                ) : undefined
              }
            />
          ))}
        </RadioSelectBoxRoot>

        {selected && (
          <details className="note" open={Boolean(answer?.note)}>
            <summary>추가 설명 남기기 (선택)</summary>
            <TextField
              label="추가 설명"
              value={answer?.note ?? ''}
              onValueChange={({ value }) => props.onNote(value)}
            >
              <TextFieldTextarea
                className="note__input"
                placeholder="선택지만으로 설명하기 어려운 상황이 있다면 적어 주세요."
              />
            </TextField>
          </details>
        )}
      </div>

      <div className="step-card__foot">
        <ActionButton variant="neutralWeak" size="large" onClick={props.onPrev}>
          이전
        </ActionButton>
        <span className="step-card__hint">{selected ? '' : '해당하는 선택지를 고르면 다음 문항으로 넘어갈 수 있습니다.'}</span>
        <ActionButton variant="brandSolid" size="large" disabled={!selected} onClick={props.onNext}>
          {isLast ? '응답 요약 보기' : '다음 문항'}
        </ActionButton>
      </div>
    </section>
  );
}
