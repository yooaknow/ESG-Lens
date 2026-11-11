import type { CompanyProfile } from '../types';
import { PROFILE_FIELDS } from '../data/surveyData';
import { ActionButton } from '../seed-design/ui/action-button';
import { ChipLabel, RadioChipItem, RadioChipRoot } from '../seed-design/ui/chip';
import { TextField, TextFieldInput } from '../seed-design/ui/text-field';
import { AreaBadge } from './AreaBadge';

interface Props {
  profile: CompanyProfile;
  complete: boolean;
  questionCount: number;
  onChange: (key: keyof CompanyProfile, value: string) => void;
  onNext: () => void;
}

export function CompanyInfoStep({ profile, complete, questionCount, onChange, onNext }: Props) {
  const filled = PROFILE_FIELDS.filter((f) => profile[f.key] !== null).length + (profile.name?.trim() ? 1 : 0);
  const fieldCount = PROFILE_FIELDS.length + 1;

  return (
    <section className="card step-card" aria-labelledby="basic-title">
      <div className="step-card__head">
        <AreaBadge area="BASIC">기업 기본정보</AreaBadge>
        <span className="step-card__count">
          {filled} / {fieldCount} 항목 입력
        </span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: `${(filled / fieldCount) * 100}%` }} />
      </div>

      <div className="step-card__body">
        <h2 id="basic-title" className="question__text">
          진단을 시작하기 전에
          <br />
          회사 정보를 선택해 주세요
        </h2>
        <p className="question__help">원청 점검에 대비한 진단에 함께 기록합니다. 직원 수에 따라 법정 의무 안내가 달라지고, 입력한 내용은 언제든 다시 바꿀 수 있습니다.</p>

        <div className="profile-fields">
          <div className="profile-field">
            <div className="profile-field__label">
              <span>회사명</span>
              <span className="profile-field__help">AI 증빙 검토에서 서류에 적힌 회사명과 대조합니다.</span>
            </div>
            <TextField value={profile.name ?? ''} onValueChange={({ value }) => onChange('name', value)}>
              <TextFieldInput id="profile-name" aria-label="회사명" placeholder="예: 그린스텝테크" />
            </TextField>
          </div>
          {PROFILE_FIELDS.map((field) => (
            <div className="profile-field" key={field.key}>
              <div className="profile-field__label">
                <span id={`label-${field.key}`}>{field.label}</span>
                <span className="profile-field__help">{field.help}</span>
              </div>
              <RadioChipRoot
                className="chip-group"
                aria-labelledby={`label-${field.key}`}
                value={profile[field.key] ?? ''}
                onValueChange={(value) => onChange(field.key, value)}
              >
                {field.options.map((option) => (
                  <RadioChipItem key={option.value} value={option.value} variant="outlineStrong" size="large">
                    <ChipLabel>{option.label}</ChipLabel>
                  </RadioChipItem>
                ))}
              </RadioChipRoot>
            </div>
          ))}
        </div>
      </div>

      <div className="step-card__foot">
        <span className="step-card__hint">
          {complete ? `공급망 대응 K-ESG 기초 25개 항목을 질문 ${questionCount}개로 확인합니다.` : '회사명을 넣고 네 항목을 모두 고르면 진단을 시작할 수 있습니다.'}
        </span>
        <ActionButton variant="brandSolid" size="large" disabled={!complete} onClick={onNext}>
          진단 문항 시작
        </ActionButton>
      </div>
    </section>
  );
}
