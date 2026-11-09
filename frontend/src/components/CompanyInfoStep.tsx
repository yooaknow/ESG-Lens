import type { CompanyProfile } from '../types';
import { PROFILE_FIELDS } from '../data/surveyData';

interface Props {
  profile: CompanyProfile;
  complete: boolean;
  questionCount: number;
  onChange: (key: keyof CompanyProfile, value: string) => void;
  onNext: () => void;
}

export function CompanyInfoStep({ profile, complete, questionCount, onChange, onNext }: Props) {
  const filled = PROFILE_FIELDS.filter((f) => profile[f.key] !== null).length;

  return (
    <section className="card step-card" aria-labelledby="basic-title">
      <div className="step-card__head">
        <span className="area-badge area-badge--basic">기업 기본정보</span>
        <span className="step-card__count">
          {filled} / {PROFILE_FIELDS.length} 항목 선택
        </span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: `${(filled / PROFILE_FIELDS.length) * 100}%` }} />
      </div>

      <div className="step-card__body">
        <h2 id="basic-title" className="question__text">
          진단을 시작하기 전에 회사 정보를 선택해 주세요.
        </h2>
        <p className="question__help">선택한 정보에 따라 이후 진단 문항이 달라집니다. 입력한 내용은 언제든 다시 바꿀 수 있습니다.</p>

        <div className="profile-fields">
          {PROFILE_FIELDS.map((field) => (
            <div className="profile-field" key={field.key}>
              <div className="profile-field__label">
                <span id={`label-${field.key}`}>{field.label}</span>
                <span className="profile-field__help">{field.help}</span>
              </div>
              <div className="chip-group" role="radiogroup" aria-labelledby={`label-${field.key}`}>
                {field.options.map((option) => {
                  const selected = profile[field.key] === option.value;
                  return (
                    <button
                      type="button"
                      key={option.value}
                      role="radio"
                      aria-checked={selected}
                      className={selected ? 'chip is-selected' : 'chip'}
                      onClick={() => onChange(field.key, option.value)}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="step-card__foot">
        <span className="step-card__hint">
          {complete ? `선택한 정보 기준으로 진단 문항 ${questionCount}개가 준비되었습니다.` : '네 항목을 모두 선택하면 진단 문항이 준비됩니다.'}
        </span>
        <button type="button" className="btn btn--primary" disabled={!complete} onClick={onNext}>
          진단 문항 시작 <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}
