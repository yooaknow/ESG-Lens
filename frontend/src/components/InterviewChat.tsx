import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Answer, CompanyProfile, CriteriaItem, ItemResult } from '../types';
import { CRITERIA } from '../data/criteria';
import { AREA_LABEL, CHECK_TYPE_LABEL, PROFILE_FIELDS, profileLabel } from '../data/surveyData';
import type { ServerSync } from '../hooks/useSurvey';
import { ActionButton } from '../seed-design/ui/action-button';
import { Badge } from '../seed-design/ui/badge';
import { ChipLabel, RadioChipItem, RadioChipRoot, ToggleChip } from '../seed-design/ui/chip';
import { TextField, TextFieldTextarea } from '../seed-design/ui/text-field';
import { NONE_FACT, needsEvidence } from '../utils/judge';
import { answerDetails } from '../utils/summary';
import { AreaBadge } from './AreaBadge';
import { EvidenceReview } from './EvidenceReview';
import { LeafIcon } from './icons';
import { NumberInput } from './NumberInput';
import { BasisBadge, StatusBadge } from './StatusBadge';

interface Props {
  profile: CompanyProfile;
  items: CriteriaItem[];
  answers: Record<string, Answer>;
  results: Record<string, ItemResult>;
  /** 지금 묻고 있는 문항 순서 (1부터) */
  step: number;
  savedAt: string | null;
  sync: ServerSync;
  onSelect: (itemId: string, choiceId: string) => void;
  onToggleCheck: (itemId: string, checkId: string) => void;
  onToggleFact: (itemId: string, factId: string) => void;
  onExtra: (itemId: string, extraId: string) => void;
  onValue: (itemId: string, key: string, value: string) => void;
  onNote: (itemId: string, note: string) => void;
  onUploadEvidence: (itemId: string, checkId: string, files: File[]) => void;
  onApplyEvidence: (itemId: string, checkId: string, applied: boolean) => void;
  onRemoveEvidence: (itemId: string, checkId: string) => void;
  onJump: (step: number) => void;
  onPrev: () => void;
  onNext: () => void;
}

const DERIVED = CRITERIA.filter((item) => item.derivedFrom);

function formatTime(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function saveText(savedAt: string | null, sync: ServerSync) {
  if (sync.state === 'saving') return '서버에 저장 중';
  if (sync.state === 'saved') return `서버 저장 ${formatTime(sync.at)}`;
  if (sync.state === 'error') return '서버 저장 실패, 브라우저에만 임시저장됨';
  return savedAt ? `임시저장 ${formatTime(savedAt)}` : null;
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
 * 공급망 대응 K-ESG 기초 진단항목을 대화 형식으로 묻는다.
 * 질문은 진단 도우미의 말풍선으로 쌓이고, 답은 아래 '답변 선택'의 선택지와 증빙 체크로만 받는다.
 * 상태는 판정 기준표의 규칙으로 정하며, 자유 입력은 담당자 확인용 메모로만 저장한다.
 */
export function InterviewChat(props: Props) {
  const { profile, items, answers, results, step, savedAt, sync } = props;
  const current = items[step - 1];
  const answer = answers[current.id];
  const result = results[current.id];
  const choice = current.choices.find((c) => c.id === answer?.choiceId);
  const areaItems = items.filter((q) => q.area === current.area);
  const isLast = step === items.length;
  const profileText = PROFILE_FIELDS.map((f) => profileLabel(f.key, profile[f.key])).join(', ');
  const showFacts = choice?.outcome.kind === 'factCheck' && current.factCheck;
  const showExtra = choice && current.extra?.appliesTo.includes(choice.id);
  const showEvidence = needsEvidence(current, answer);
  const visibleParts = current.parts?.filter((p) => p.notApplicableWhen !== answer?.choiceId);
  const facts = answer?.facts ?? [];

  // 추가 설명 칸은 평소에는 접어 두어 한 화면 안에 대화와 선택지가 함께 보이게 한다.
  const [noteOpenFor, setNoteOpenFor] = useState<string | null>(null);
  const showNote = noteOpenFor === current.id || Boolean(answer?.note);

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

  const evidenceChips = (checks: CriteriaItem['checks']) => (
    <div className="reply-chips">
      {checks.map((check) => (
        <ToggleChip
          key={check.id}
          variant="outlineStrong"
          size="medium"
          checked={answer?.checks.includes(check.id) ?? false}
          onCheckedChange={() => props.onToggleCheck(current.id, check.id)}
        >
          <ChipLabel>
            {check.label}
            {check.required && <span className="required-mark"> 필수</span>}
          </ChipLabel>
        </ToggleChip>
      ))}
    </div>
  );

  return (
    <section className="card step-card interview" aria-labelledby="interview-title">
      <div className="step-card__head">
        <AreaBadge area={current.area}>{AREA_LABEL[current.area]}</AreaBadge>
        <span className="step-card__count">
          {AREA_LABEL[current.area].split(' ')[0]} 문항 {areaItems.indexOf(current) + 1} / {areaItems.length}
        </span>
        <span className={sync.state === 'error' ? 'autosave is-error' : 'autosave'}>{saveText(savedAt, sync)}</span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <div className="progress-track__bar" style={{ width: `${(step / items.length) * 100}%` }} />
      </div>

      <h2 id="interview-title" className="sr-only">
        진단 대화
      </h2>
      <div className="chat" ref={logRef} role="log" aria-label="진단 대화 기록">
        <div className="chat__content" ref={contentRef}>
          <BotMessage>
            <p className="chat-bubble__name">진단 도우미</p>
            <p>
              {profileText} 기준으로 공급망 대응 K-ESG 기초 진단항목 25개를 확인합니다. 질문마다 아래{' '}
              <strong>답변 선택</strong>에서 가장 가까운 답을 누르고, 갖고 있는 서류를 체크해 주세요. 상태는 체크한 증빙으로
              정해집니다.
            </p>
            <button type="button" className="link chat-link" onClick={() => props.onJump(0)}>
              기본정보 다시 고르기
            </button>
          </BotMessage>

          {items.slice(0, step).map((item, i) => {
            const number = i + 1;
            const isCurrent = number === step;
            const a = answers[item.id];
            const r = results[item.id];
            const picked = item.choices.find((c) => c.id === a?.choiceId);
            const details = answerDetails(item, a);
            const areaStarts = i === 0 || items[i - 1].area !== item.area;
            const derived = DERIVED.filter((d) => d.derivedFrom === item.id && results[d.id]?.status);

            return (
              <Fragment key={item.id}>
                {areaStarts && (
                  <div className="chat-divider">
                    <span>{AREA_LABEL[item.area]} 영역</span>
                  </div>
                )}

                <BotMessage current={isCurrent}>
                  <div className="question__meta">
                    <Badge tone="neutral" variant="outline">
                      {item.id}
                    </Badge>
                    <span className="kesg-tag__name">{item.title}</span>
                    {isCurrent && (
                      <Badge tone="neutral" variant="weak">
                        {CHECK_TYPE_LABEL[item.checkType]}
                      </Badge>
                    )}
                  </div>
                  <p className="chat-question">
                    Q{number}. {item.question}
                  </p>
                  {isCurrent && item.help && <p className="chat-help">{item.help}</p>}
                </BotMessage>

                {picked ? (
                  <div className="chat-row chat-row--user">
                    <div className="chat-bubble chat-bubble--user">
                      <p className="chat-answer">{picked.label}</p>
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
                      <StatusBadge status={r.status} prefix="판정: " />
                      {r.status === 'CONFIRMED' && <BasisBadge basis={r.basis} />}
                      {!isCurrent && (
                        <button type="button" className="link chat-link" onClick={() => props.onJump(number)}>
                          답 바꾸기
                        </button>
                      )}
                    </div>
                    {isCurrent && r.status && <p className="chat-reason">{r.reason}</p>}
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

                {derived.map((d) => (
                  <BotMessage key={d.id}>
                    <p className="chat-derived">
                      <strong>
                        {d.id} {d.title}
                      </strong>
                      은 따로 묻지 않고 이 답으로 판정했습니다.
                    </p>
                    <StatusBadge status={results[d.id].status} prefix="판정: " />
                  </BotMessage>
                ))}
              </Fragment>
            );
          })}
        </div>
      </div>

      <div className="chat-composer">
        <div className="chat-composer__head">
          <strong id="reply-label">답변 선택</strong>
          <span>입력창 대신 선택지를 누르고, 갖고 있는 서류를 체크해 답합니다.</span>
          {choice && !showNote && (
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
          {current.choices.map((c) => (
            <RadioChipItem key={c.id} value={c.id} variant="outlineStrong" size="large">
              <ChipLabel>{c.label}</ChipLabel>
            </RadioChipItem>
          ))}
        </RadioChipRoot>

        {choice?.hint && <p className="composer-hint">{choice.hint}</p>}

        {showFacts && current.factCheck && (
          <div className="composer-extra">
            <span className="composer-extra__title">확인 질문: {current.factCheck.question}</span>
            <div className="reply-chips">
              {current.factCheck.options.map((o) => (
                <ToggleChip
                  key={o.id}
                  variant="outlineStrong"
                  size="medium"
                  checked={facts.includes(o.id)}
                  onCheckedChange={() => props.onToggleFact(current.id, o.id)}
                >
                  <ChipLabel>{o.label}</ChipLabel>
                </ToggleChip>
              ))}
              <ToggleChip
                variant="outlineStrong"
                size="medium"
                checked={facts.includes(NONE_FACT)}
                onCheckedChange={() => props.onToggleFact(current.id, NONE_FACT)}
              >
                <ChipLabel>{current.factCheck.noneLabel}</ChipLabel>
              </ToggleChip>
            </div>
          </div>
        )}

        {showExtra && current.extra && (
          <div className="composer-extra">
            <span className="composer-extra__title" id={`extra-${current.id}`}>
              추가 질문: {current.extra.text}
            </span>
            <RadioChipRoot
              key={`extra-${current.id}`}
              className="reply-chips"
              aria-labelledby={`extra-${current.id}`}
              value={answer?.extra ?? ''}
              onValueChange={(v) => props.onExtra(current.id, v)}
            >
              {current.extra.choices.map((c) => (
                <RadioChipItem key={c.id} value={c.id} variant="outlineStrong" size="medium">
                  <ChipLabel>{c.label}</ChipLabel>
                </RadioChipItem>
              ))}
            </RadioChipRoot>
          </div>
        )}

        {showEvidence && (
          <div className="composer-extra">
            <span className="composer-extra__title">갖고 있는 서류를 모두 체크해 주세요</span>
            {visibleParts
              ? visibleParts.map((part) => (
                  <div key={part.id} className="evidence-part">
                    <span className="evidence-part__label">
                      {part.label} {part.mode === 'any' ? '(하나만 있어도 됨)' : ''}
                    </span>
                    {evidenceChips(current.checks.filter((c) => c.part === part.id))}
                  </div>
                ))
              : evidenceChips(current.checks)}
            {current.checks
              .filter((c) => c.reviewable)
              .map((check) => (
                <EvidenceReview
                  key={check.id}
                  itemId={current.id}
                  check={check}
                  evidence={answer?.evidence?.[check.id]}
                  onUpload={(files) => props.onUploadEvidence(current.id, check.id, files)}
                  onApply={(applied) => props.onApplyEvidence(current.id, check.id, applied)}
                  onRemove={() => props.onRemoveEvidence(current.id, check.id)}
                />
              ))}
            {current.numbers && (
              <div className="number-fields">
                {current.numbers.map((field) => (
                  <NumberInput
                    key={field.key}
                    id={`num-${current.id}-${field.key}`}
                    field={field}
                    value={answer?.values[field.key] ?? ''}
                    onChange={(v) => props.onValue(current.id, field.key, v)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {choice && showNote && (
          <div key={`note-${current.id}`} className="note">
            <TextField
              label="추가 설명 (선택, 판정에는 쓰지 않음)"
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
        <span className="step-card__hint">
          {!choice
            ? '선택지 중 하나를 고르면 다음 질문으로 넘어갈 수 있습니다.'
            : !result.status
              ? showFacts
                ? '확인 질문에 답해 주세요.'
                : '추가 질문에 답해 주세요.'
              : ''}
        </span>
        <ActionButton variant="brandSolid" size="large" disabled={!result.status} onClick={props.onNext}>
          {isLast ? '진단 결과 보기' : '다음 질문'}
        </ActionButton>
      </div>
    </section>
  );
}
