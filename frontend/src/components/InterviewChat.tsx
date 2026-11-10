import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Answer, CompanyProfile, Question } from '../types';
import { AREA_LABEL, PROFILE_FIELDS, profileLabel } from '../data/surveyData';
import { ActionButton } from '../seed-design/ui/action-button';
import { Badge } from '../seed-design/ui/badge';
import { ChipLabel, RadioChipItem, RadioChipRoot } from '../seed-design/ui/chip';
import { TextField, TextFieldTextarea } from '../seed-design/ui/text-field';
import { answerDetails, findChoice } from '../utils/summary';
import { AreaBadge } from './AreaBadge';
import { FollowUpField } from './FollowUpField';
import { LeafIcon } from './icons';
import { ReadinessBadge } from './ReadinessBadge';

interface Props {
  profile: CompanyProfile;
  questions: Question[];
  answers: Record<string, Answer>;
  /** 지금 묻고 있는 문항 순서 (1부터) */
  step: number;
  savedAt: string | null;
  onSelect: (questionId: string, choiceId: string) => void;
  onValue: (questionId: string, key: string, value: string) => void;
  onNote: (questionId: string, note: string) => void;
  onJump: (step: number) => void;
  onPrev: () => void;
  onNext: () => void;
}

function formatTime(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function BotMessage({ current = false, children }: { current?: boolean; children: ReactNode }) {
  return (
    <div className="chat-row chat-row--bot">
      <span className="chat-avatar" aria-hidden="true">
        <LeafIcon size={14} />
      </span>
      <div className={current ? 'chat-bubble chat-bubble--bot is-current' : 'chat-bubble chat-bubble--bot'}>{children}</div>
    </div>
  );
}

/**
 * 진단 문항을 대화 형식으로 보여 준다.
 * 질문은 진단 도우미의 말풍선으로 쌓이고, 답은 아래 '답변 선택'의 선택지를 눌러서만 고른다.
 * 자유 입력창은 두지 않으며, 수치와 증빙은 고른 선택지에 딸린 정해진 칸에만 입력한다.
 */
export function InterviewChat(props: Props) {
  const { profile, questions, answers, step, savedAt } = props;
  const current = questions[step - 1];
  const answer = answers[current.id];
  const selected = findChoice(current, answer);
  const areaQuestions = questions.filter((q) => q.area === current.area);
  const isLast = step === questions.length;
  const savedTime = formatTime(savedAt);
  const profileText = PROFILE_FIELDS.map((f) => profileLabel(f.key, profile[f.key])).join(', ');

  // 추가 설명 칸은 평소에는 접어 두어 한 화면 안에 대화와 선택지가 함께 보이게 한다.
  const [noteOpenFor, setNoteOpenFor] = useState<string | null>(null);
  const showNote = noteOpenFor === current.id || Boolean(answer?.note);

  // 새 질문이 나오거나 답이 바뀌면 대화 기록의 맨 아래(지금 질문)가 보이도록 내린다.
  // 새 말풍선이 붙거나 글꼴이 늦게 적용돼 대화 기록 높이가 바뀌면 맨 아래(지금 질문)가 보이도록 내린다.
  // 처음 열 때는 바로 이동하고, 그 뒤로는 부드럽게 내린다.
  const logRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const log = logRef.current;
    const content = contentRef.current;
    if (!log || !content) return;
    let first = true;
    const observer = new ResizeObserver(() => {
      log.scrollTo({ top: log.scrollHeight, behavior: first ? 'auto' : 'smooth' });
      first = false;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="card step-card interview" aria-labelledby="interview-title">
      <div className="step-card__head">
        <AreaBadge area={current.area}>{AREA_LABEL[current.area]}</AreaBadge>
        <span className="step-card__count">
          {AREA_LABEL[current.area].split(' ')[0]} 문항 {areaQuestions.indexOf(current) + 1} / {areaQuestions.length}
        </span>
        {savedTime && <span className="autosave">임시저장 {savedTime}</span>}
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: `${(step / questions.length) * 100}%` }} />
      </div>

      <h2 id="interview-title" className="sr-only">
        진단 대화
      </h2>
      <div className="chat" ref={logRef} role="log" aria-label="진단 대화 기록">
        <div className="chat__content" ref={contentRef}>
          <BotMessage>
            <p className="chat-bubble__name">진단 도우미</p>
            <p>
              {profileText} 기준으로 진단 문항 {questions.length}개를 준비했습니다. 질문마다 아래 <strong>답변 선택</strong>에서
              우리 회사와 가장 가까운 답을 눌러 주세요. 직접 문장을 쓰지 않아도 됩니다.
            </p>
            <button type="button" className="link chat-link" onClick={() => props.onJump(0)}>
              기본정보 다시 고르기
            </button>
          </BotMessage>

          {questions.slice(0, step).map((q, i) => {
            const number = i + 1;
            const isCurrent = number === step;
            const a = answers[q.id];
            const choice = findChoice(q, a);
            const details = answerDetails(q, a);
            const areaStarts = i === 0 || questions[i - 1].area !== q.area;

            return (
              <Fragment key={q.id}>
                {areaStarts && (
                  <div className="chat-divider">
                    <span>{AREA_LABEL[q.area]} 영역</span>
                  </div>
                )}

                <BotMessage current={isCurrent}>
                  <div className="question__meta">
                    <Badge tone="neutral" variant="outline">
                      K-ESG 연계 항목
                    </Badge>
                    <span className="kesg-tag__name">{q.kesgItem}</span>
                    {isCurrent && q.appliesTo && (
                      <Badge tone="warning" variant="weak">
                        {q.appliesTo.label}
                      </Badge>
                    )}
                  </div>
                  <p className="chat-question">
                    Q{number}. {q.text}
                  </p>
                  {isCurrent && q.help && <p className="chat-help">{q.help}</p>}
                </BotMessage>

                {choice ? (
                  <div className="chat-row chat-row--user">
                    <div className="chat-bubble chat-bubble--user">
                      <p className="chat-answer">{choice.label}</p>
                      {details.length > 0 && (
                        <ul className="chat-details">
                          {details.map((d) => (
                            <li key={d}>{d}</li>
                          ))}
                        </ul>
                      )}
                      {a?.note && <p className="chat-note">추가 설명: {a.note}</p>}
                    </div>
                    <div className="chat-meta">
                      <ReadinessBadge readiness={choice.readiness} prefix="분류: " />
                      {!isCurrent && (
                        <button type="button" className="link chat-link" onClick={() => props.onJump(number)}>
                          답 바꾸기
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  !isCurrent && (
                    <div className="chat-row chat-row--user">
                      <button type="button" className="chat-skipped" onClick={() => props.onJump(number)}>
                        아직 답하지 않은 질문입니다. 눌러서 답하기
                      </button>
                    </div>
                  )
                )}
              </Fragment>
            );
          })}
        </div>
      </div>

      <div className="chat-composer">
        <div className="chat-composer__head">
          <strong id="reply-label">답변 선택</strong>
          <span>입력창 대신 선택지를 눌러 답합니다. 선택지마다 K-ESG 대응 수준이 정해져 있습니다.</span>
          {selected && !showNote && (
            <button type="button" className="link chat-link note-toggle" onClick={() => setNoteOpenFor(current.id)}>
              + 추가 설명 남기기 (선택)
            </button>
          )}
        </div>
        <RadioChipRoot
          key={`reply-${current.id}`}
          className="reply-chips"
          aria-labelledby="reply-label"
          value={answer?.choiceId ?? ''}
          onValueChange={(choiceId) => props.onSelect(current.id, choiceId)}
        >
          {current.choices.map((choice) => (
            <RadioChipItem key={choice.id} value={choice.id} variant="outlineStrong" size="large">
              <ChipLabel>{choice.label}</ChipLabel>
            </RadioChipItem>
          ))}
        </RadioChipRoot>

        {selected?.followUps && (
          <div className="composer-extra">
            <span className="composer-extra__title">고른 답에 덧붙일 정보 (선택)</span>
            <div className="choice-follow-ups">
              {selected.followUps.map((field) => (
                <FollowUpField
                  key={`${selected.id}-${field.key}`}
                  idPrefix={`fu-${current.id}-${selected.id}`}
                  field={field}
                  value={answer?.values[field.key] ?? ''}
                  onChange={(v) => props.onValue(current.id, field.key, v)}
                />
              ))}
            </div>
          </div>
        )}

        {selected && showNote && (
          <div key={`note-${current.id}`} className="note">
            <TextField
              label="추가 설명 (선택, 분류에는 쓰지 않음)"
              value={answer?.note ?? ''}
              onValueChange={({ value }) => props.onNote(current.id, value)}
            >
              <TextFieldTextarea
                className="note__input"
                autoFocus={!answer?.note}
                placeholder="선택지만으로 설명하기 어려운 상황이 있다면 적어 주세요. 담당자 확인용 메모로만 저장됩니다."
              />
            </TextField>
          </div>
        )}
      </div>

      <div className="step-card__foot">
        <ActionButton variant="neutralWeak" size="large" onClick={props.onPrev}>
          이전
        </ActionButton>
        <span className="step-card__hint">{selected ? '' : '선택지 중 하나를 고르면 다음 질문으로 넘어갈 수 있습니다.'}</span>
        <ActionButton variant="brandSolid" size="large" disabled={!selected} onClick={props.onNext}>
          {isLast ? '응답 요약 보기' : '다음 질문'}
        </ActionButton>
      </div>
    </section>
  );
}
