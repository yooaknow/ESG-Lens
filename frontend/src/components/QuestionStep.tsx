import type { Answer, FollowUp, Question } from '../types';
import { AREA_LABEL } from '../data/surveyData';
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

const CHOICE_KEYS = ['A', 'B', 'C', 'D', 'E'];

function formatTime(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function FollowUpField({ field, value, onChange }: { field: FollowUp; value: string; onChange: (v: string) => void }) {
  const id = `fu-${field.key}`;

  if (field.kind === 'evidence') {
    return (
      <div className="follow-up">
        <span className="follow-up__label">{field.label}</span>
        <div className="file-field">
          <label className="btn btn--ghost btn--sm">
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

  return (
    <div className="follow-up">
      <label className="follow-up__label" htmlFor={id}>
        {field.label}
      </label>
      <div className="input-with-unit">
        <input
          id={id}
          className="input"
          type={field.kind === 'number' ? 'number' : 'text'}
          inputMode={field.kind === 'number' ? 'decimal' : undefined}
          min={field.kind === 'number' ? 0 : undefined}
          placeholder={field.placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {field.kind === 'number' && <span className="input-with-unit__unit">{field.unit}</span>}
      </div>
    </div>
  );
}

export function QuestionStep(props: Props) {
  const { question, number, total, areaIndex, areaTotal, answer, savedAt, isLast } = props;
  const selected = question.choices.find((c) => c.id === answer?.choiceId);
  const savedTime = formatTime(savedAt);

  return (
    <section className="card step-card" aria-labelledby="question-title">
      <div className="step-card__head">
        <span className={`area-badge area-badge--${question.area}`}>{AREA_LABEL[question.area]}</span>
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
          <span className="kesg-tag">K-ESG 연계 항목</span>
          <span className="kesg-tag__name">{question.kesgItem}</span>
          {question.appliesTo && <span className="branch-tag">{question.appliesTo.label}</span>}
        </div>
        <h2 id="question-title" className="question__text">
          Q{number}. {question.text}
        </h2>
        {question.help && <p className="question__help">{question.help}</p>}

        <fieldset className="choices">
          <legend className="sr-only">{question.text}</legend>
          {question.choices.map((choice, i) => {
            const isSelected = choice.id === answer?.choiceId;
            return (
              <div key={choice.id} className={isSelected ? 'choice is-selected' : 'choice'}>
                <label className="choice__row">
                  <input
                    type="radio"
                    className="sr-only"
                    name={question.id}
                    value={choice.id}
                    checked={isSelected}
                    onChange={() => props.onSelect(choice.id)}
                  />
                  <span className="choice__key" aria-hidden="true">
                    {CHOICE_KEYS[i]}
                  </span>
                  <span className="choice__label">{choice.label}</span>
                  <span className="choice__radio" aria-hidden="true" />
                </label>
                {isSelected && choice.followUps && (
                  <div className="choice__follow-ups">
                    {choice.followUps.map((field) => (
                      <FollowUpField
                        key={field.key}
                        field={field}
                        value={answer?.values[field.key] ?? ''}
                        onChange={(v) => props.onValue(field.key, v)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>

        {selected && (
          <details className="note" open={Boolean(answer?.note)}>
            <summary>추가 설명 남기기 (선택)</summary>
            <textarea
              className="input note__input"
              rows={3}
              placeholder="선택지만으로 설명하기 어려운 상황이 있다면 적어 주세요."
              value={answer?.note ?? ''}
              onChange={(e) => props.onNote(e.target.value)}
            />
          </details>
        )}
      </div>

      <div className="step-card__foot">
        <button type="button" className="btn btn--ghost" onClick={props.onPrev}>
          <span aria-hidden="true">←</span> 이전
        </button>
        <span className="step-card__hint">{selected ? '' : '해당하는 선택지를 고르면 다음 문항으로 넘어갈 수 있습니다.'}</span>
        <button type="button" className="btn btn--primary" disabled={!selected} onClick={props.onNext}>
          {isLast ? '응답 요약 보기' : '다음 문항'} <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}
