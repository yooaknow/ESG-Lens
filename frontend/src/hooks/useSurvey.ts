import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Answer, CompanyProfile, CriteriaItem, EvidenceState, View } from '../types';
import { ApiRequestError, api } from '../api/client';
import { ASKED_ITEMS, CRITERIA } from '../data/criteria';
import { isProfileComplete } from '../data/surveyData';
import { NONE_FACT, judgeAll } from '../utils/judge';
import { buildPayload } from '../utils/summary';

// 문항이 공급망 대응 K-ESG 기초 25개로 바뀌어 이전(v1) 임시저장과 호환되지 않는다.
const STORAGE_KEY = 'esg-lens:survey:v2';
const SERVER_SAVE_DELAY_MS = 1200;
const EVIDENCE_POLL_MS = 1500;

interface SurveyState {
  profile: CompanyProfile;
  answers: Record<string, Answer>;
  /** 0은 기업 기본정보, 1부터는 묻는 문항 순서 */
  step: number;
  view: View;
  savedAt: string | null;
  /** 서버에 저장된 응답 id. 로그인 없이 이 id로 이어서 저장한다. */
  serverId: string | null;
}

export interface ServerSync {
  state: 'idle' | 'saving' | 'saved' | 'error';
  at: string | null;
  message?: string;
}

const EMPTY_PROFILE: CompanyProfile = { name: null, industry: null, employees: null, listing: null, client: null };
const INITIAL_STATE: SurveyState = {
  profile: EMPTY_PROFILE,
  answers: {},
  step: 0,
  view: 'survey',
  savedAt: null,
  serverId: null,
};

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
  const [sync, setSync] = useState<ServerSync>({ state: 'idle', at: null });

  // 응답이 바뀔 때마다 브라우저에 임시저장한다. 저장소를 쓸 수 없는 환경에서는 화면 상태만 유지한다.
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

  const results = useMemo(() => judgeAll(CRITERIA, state.answers, state.profile), [state.answers, state.profile]);
  const profileComplete = isProfileComplete(state.profile);
  const lastStep = ASKED_ITEMS.length;
  const step = Math.min(state.step, lastStep);
  const currentItem: CriteriaItem | null = step === 0 ? null : ASKED_ITEMS[step - 1];

  // 응답이 멈추고 잠시 뒤 서버에도 저장한다. 서버가 꺼져 있어도 브라우저 임시저장은 그대로 남는다.
  const serverIdRef = useRef(state.serverId);
  const latest = useRef({ state, results });
  latest.current = { state, results };
  useEffect(() => {
    if (!profileComplete || !state.savedAt) return;
    const timer = window.setTimeout(async () => {
      const { state: s, results: r } = latest.current;
      const body = buildPayload(s.profile, CRITERIA, s.answers, r);
      setSync((prev) => ({ ...prev, state: 'saving' }));
      try {
        const saved = serverIdRef.current
          ? await api.updateSurveyResponse(serverIdRef.current, body)
          : await api.createSurveyResponse(body);
        serverIdRef.current = saved.id;
        setState((prev) => (prev.serverId === saved.id ? prev : { ...prev, serverId: saved.id }));
        setSync({ state: 'saved', at: saved.updated_at });
      } catch (err) {
        // 서버에서 지워진 응답이면 다음 변경 때 새로 만든다.
        if (err instanceof ApiRequestError && err.status === 404) {
          serverIdRef.current = null;
          setState((prev) => ({ ...prev, serverId: null }));
        }
        setSync({
          state: 'error',
          at: null,
          message: err instanceof ApiRequestError ? err.message : '서버에 저장하지 못했습니다.',
        });
      }
    }, SERVER_SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [state.savedAt, profileComplete]);

  const setProfileField = (key: keyof CompanyProfile, value: string) =>
    update((prev) => ({ profile: { ...prev.profile, [key]: value } }));

  // AI 증빙 검토: 서류를 올리고, 서버의 검토가 끝날 때까지 상태를 주기적으로 확인한다.
  const setEvidence = useCallback(
    (itemId: string, checkId: string, patch: (before: EvidenceState | undefined) => EvidenceState | null) =>
      update((prev) => {
        const answer = prev.answers[itemId];
        if (!answer) return {};
        const evidence = { ...(answer.evidence ?? {}) };
        const next = patch(evidence[checkId]);
        if (next) evidence[checkId] = next;
        else delete evidence[checkId];
        return { answers: { ...prev.answers, [itemId]: { ...answer, evidence } } };
      }),
    [update],
  );

  const polling = useRef(new Set<string>());
  const pollEvidence = useCallback(
    (itemId: string, checkId: string, reviewId: string) => {
      if (polling.current.has(reviewId)) return;
      polling.current.add(reviewId);
      const tick = async () => {
        try {
          const review = await api.getEvidenceReview(reviewId);
          setEvidence(itemId, checkId, (before) =>
            before?.reviewId !== reviewId
              ? before ?? null
              : {
                  ...before,
                  status: review.status,
                  result: review.result,
                  errorMessage: review.error_message,
                  fileNames: review.files.map((f) => f.name),
                },
          );
          if (review.status === 'PENDING' || review.status === 'PROCESSING') {
            window.setTimeout(tick, EVIDENCE_POLL_MS);
            return;
          }
        } catch (err) {
          setEvidence(itemId, checkId, (before) =>
            before?.reviewId !== reviewId
              ? before ?? null
              : {
                  ...before,
                  status: 'FAILED',
                  errorMessage: err instanceof ApiRequestError ? err.message : '검토 결과를 불러오지 못했습니다.',
                },
          );
        }
        polling.current.delete(reviewId);
      };
      void tick();
    },
    [setEvidence],
  );

  // 새로고침 뒤에도 진행 중이던 검토를 이어서 확인한다.
  useEffect(() => {
    for (const [itemId, answer] of Object.entries(state.answers)) {
      for (const [checkId, ev] of Object.entries(answer.evidence ?? {})) {
        if (ev.status === 'PENDING' || ev.status === 'PROCESSING') pollEvidence(itemId, checkId, ev.reviewId);
      }
    }
    // 처음 열 때 한 번만 확인한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uploadEvidence = async (itemId: string, checkId: string, files: File[]) => {
    if (!files.length) return;
    // 서류를 올렸다면 갖고 있다는 뜻이므로 증빙 체크도 함께 켠다.
    update((prev) => {
      const answer = prev.answers[itemId];
      if (!answer || answer.checks.includes(checkId)) return {};
      return { answers: { ...prev.answers, [itemId]: { ...answer, checks: [...answer.checks, checkId] } } };
    });
    const uploading: EvidenceState = {
      reviewId: '',
      status: 'PENDING',
      fileNames: files.map((f) => f.name),
      result: null,
      errorMessage: null,
      applied: false,
    };
    setEvidence(itemId, checkId, () => uploading);
    try {
      const review = await api.uploadEvidence({
        itemId,
        checkId,
        files,
        companyName: state.profile.name,
        surveyResponseId: serverIdRef.current,
      });
      setEvidence(itemId, checkId, () => ({ ...uploading, reviewId: review.id, status: review.status }));
      pollEvidence(itemId, checkId, review.id);
    } catch (err) {
      setEvidence(itemId, checkId, () => ({
        ...uploading,
        status: 'FAILED',
        errorMessage: err instanceof ApiRequestError ? err.message : '서류를 올리지 못했습니다.',
      }));
    }
  };

  const applyEvidence = (itemId: string, checkId: string, applied: boolean) =>
    setEvidence(itemId, checkId, (before) => (before ? { ...before, applied } : null));

  const removeEvidence = (itemId: string, checkId: string) => setEvidence(itemId, checkId, () => null);

  const patchAnswer = (itemId: string, patch: (before: Answer) => Partial<Answer>) =>
    update((prev) => {
      const before = prev.answers[itemId];
      if (!before) return {};
      return { answers: { ...prev.answers, [itemId]: { ...before, ...patch(before) } } };
    });

  const selectChoice = (itemId: string, choiceId: string) =>
    update((prev) => {
      const before = prev.answers[itemId];
      // 갖고 있는 증빙과 숫자는 선택지를 바꿔도 그대로 두고, 사실 확인 답은 같은 선택지일 때만 남긴다.
      const next: Answer = {
        choiceId,
        checks: before?.checks ?? [],
        facts: before?.choiceId === choiceId ? before.facts : [],
        extra: before?.extra,
        values: before?.values ?? {},
        note: before?.note,
      };
      return { answers: { ...prev.answers, [itemId]: next } };
    });

  const toggleCheck = (itemId: string, checkId: string) =>
    patchAnswer(itemId, (a) => ({
      checks: a.checks.includes(checkId) ? a.checks.filter((c) => c !== checkId) : [...a.checks, checkId],
    }));

  // ‘모두 없어요’는 다른 항목과 함께 고를 수 없다.
  const toggleFact = (itemId: string, factId: string) =>
    patchAnswer(itemId, (a) => {
      const facts = a.facts ?? [];
      if (factId === NONE_FACT) return { facts: facts.includes(NONE_FACT) ? [] : [NONE_FACT] };
      const rest = facts.filter((f) => f !== NONE_FACT);
      return { facts: rest.includes(factId) ? rest.filter((f) => f !== factId) : [...rest, factId] };
    });

  const setExtra = (itemId: string, extraId: string) => patchAnswer(itemId, () => ({ extra: extraId }));

  const setValue = (itemId: string, key: string, value: string) =>
    patchAnswer(itemId, (a) => ({ values: { ...a.values, [key]: value } }));

  const setNote = (itemId: string, note: string) => patchAnswer(itemId, () => ({ note }));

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

  const reset = () => {
    serverIdRef.current = null;
    setSync({ state: 'idle', at: null });
    setState({ ...INITIAL_STATE, savedAt: null });
  };

  return {
    profile: state.profile,
    answers: state.answers,
    results,
    view: state.view,
    savedAt: state.savedAt,
    serverId: state.serverId,
    sync,
    step,
    lastStep,
    items: ASKED_ITEMS,
    profileComplete,
    currentItem,
    setProfileField,
    uploadEvidence,
    applyEvidence,
    removeEvidence,
    selectChoice,
    toggleCheck,
    toggleFact,
    setExtra,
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
