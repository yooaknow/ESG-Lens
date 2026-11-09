import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Answer, CompanyProfile, Question, View } from '../types';
import { QUESTIONS, applicableQuestions, isProfileComplete } from '../data/surveyData';

const STORAGE_KEY = 'esg-lens:survey:v1';

interface SurveyState {
  profile: CompanyProfile;
  answers: Record<string, Answer>;
  /** 0은 기업 기본정보, 1부터는 적용 문항 순서 */
  step: number;
  view: View;
  savedAt: string | null;
}

const EMPTY_PROFILE: CompanyProfile = { industry: null, listing: null, employees: null, supplier: null };
const INITIAL_STATE: SurveyState = { profile: EMPTY_PROFILE, answers: {}, step: 0, view: 'survey', savedAt: null };

function loadState(): SurveyState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<SurveyState>;
    return { ...INITIAL_STATE, ...parsed, profile: { ...EMPTY_PROFILE, ...parsed.profile } };
  } catch {
    return INITIAL_STATE;
  }
}

/** 다른 화면에서 진단 설문에 입력한 기업 기본정보를 함께 쓰기 위해 저장된 값을 읽는다. */
export function readSavedProfile(): CompanyProfile {
  return loadState().profile;
}

export function useSurvey() {
  const [state, setState] = useState<SurveyState>(loadState);

  // 응답이 바뀔 때마다 임시저장한다. 저장소를 쓸 수 없는 환경에서는 화면 상태만 유지한다.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* 무시 */
    }
  }, [state]);

  const update = useCallback((patch: (prev: SurveyState) => Partial<SurveyState>) => {
    setState((prev) => ({ ...prev, ...patch(prev), savedAt: new Date().toISOString() }));
  }, []);

  const questions = useMemo(() => applicableQuestions(state.profile), [state.profile]);
  const excluded = useMemo(() => QUESTIONS.filter((q) => !questions.includes(q)), [questions]);
  const profileComplete = isProfileComplete(state.profile);
  const lastStep = questions.length;
  const step = Math.min(state.step, lastStep);
  const currentQuestion: Question | null = step === 0 ? null : questions[step - 1];

  const setProfileField = (key: keyof CompanyProfile, value: string) =>
    update((prev) => ({ profile: { ...prev.profile, [key]: value } }));

  const selectChoice = (questionId: string, choiceId: string) =>
    update((prev) => {
      const before = prev.answers[questionId];
      // 선택지가 바뀌면 후속 입력 항목도 달라지므로 이전 입력값은 비운다.
      const values = before?.choiceId === choiceId ? before.values : {};
      return { answers: { ...prev.answers, [questionId]: { choiceId, values, note: before?.note } } };
    });

  const setValue = (questionId: string, key: string, value: string) =>
    update((prev) => {
      const before = prev.answers[questionId];
      if (!before) return {};
      return {
        answers: { ...prev.answers, [questionId]: { ...before, values: { ...before.values, [key]: value } } },
      };
    });

  const setNote = (questionId: string, note: string) =>
    update((prev) => {
      const before = prev.answers[questionId];
      if (!before) return {};
      return { answers: { ...prev.answers, [questionId]: { ...before, note } } };
    });

  const goTo = (target: number) =>
    update(() => ({ step: Math.max(0, Math.min(target, lastStep)), view: 'survey' }));

  const next = () => {
    if (step >= lastStep) {
      update(() => ({ view: 'summary' }));
      return;
    }
    goTo(step + 1);
  };

  const prev = () => goTo(step - 1);

  const showSummary = () => update(() => ({ view: 'summary' }));

  const reset = () => setState({ ...INITIAL_STATE, savedAt: null });

  return {
    profile: state.profile,
    answers: state.answers,
    view: state.view,
    savedAt: state.savedAt,
    step,
    lastStep,
    questions,
    excluded,
    profileComplete,
    currentQuestion,
    setProfileField,
    selectChoice,
    setValue,
    setNote,
    goTo,
    next,
    prev,
    showSummary,
    reset,
  };
}

export type SurveyController = ReturnType<typeof useSurvey>;
