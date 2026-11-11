export type Area = 'E' | 'S' | 'G';

/**
 * 판정 기준표의 상태 5종.
 * 확인됨: 기본 요건과 필수 증빙을 갖춤, 부분확인: 활동은 있으나 증빙이 일부 빠짐,
 * 미구축: 기본 요건 미충족, 비적용: 법이나 사업 구조상 해당 없음, 확인필요: 모름 또는 담당자 확인 필요
 */
export type Status = 'CONFIRMED' | 'PARTIAL' | 'NOT_BUILT' | 'NOT_APPLICABLE' | 'NEEDS_CHECK';

/** 점검 유형: 단계형(5단계), 선택형(5요건), 추세형(5개년 원단위) */
export type CheckType = 'STAGE' | 'REQUIREMENT' | 'TREND';

export type Industry = 'AUTO_PARTS' | 'ELECTRONICS_PARTS' | 'METAL_MACHINING' | 'OTHER_MANUFACTURING';
export type EmployeeRange = 'UNDER_30' | 'FROM_30_TO_49' | 'FROM_50_TO_299' | 'OVER_300';
export type Listing = 'LISTED' | 'UNLISTED';
export type ClientType = 'DOMESTIC_AUTO' | 'GLOBAL_AUTO' | 'ELECTRONICS' | 'OTHER';

export interface CompanyProfile {
  /** 회사명. AI 증빙 검토에서 서류의 회사명과 대조한다. */
  name: string | null;
  industry: Industry | null;
  employees: EmployeeRange | null;
  listing: Listing | null;
  client: ClientType | null;
}

export interface ProfileOption {
  value: string;
  label: string;
}

export interface ProfileField {
  key: Exclude<keyof CompanyProfile, 'name'>;
  label: string;
  help: string;
  options: ProfileOption[];
}

/** 선택지를 골랐을 때 판정이 이어지는 방식 */
export type ChoiceOutcome =
  /** 아래 증빙 체크로 판정한다 */
  | { kind: 'evaluate' }
  /** 고르면 바로 상태가 정해진다. 비적용은 선택지로 고를 수 없다 */
  | { kind: 'status'; status: Exclude<Status, 'NOT_APPLICABLE'> }
  /** 사실 확인 질문(설비, 물질, 작업)으로 비적용 여부를 가린다 */
  | { kind: 'factCheck' };

export interface Choice {
  id: string;
  label: string;
  outcome: ChoiceOutcome;
  /** 고른 뒤 함께 보여 줄 안내 */
  hint?: string;
  /** 법 위반 가능성처럼 결과 화면에 따로 표시할 위험 */
  risk?: string;
  /** 위험 표시를 상시 근로자 30인 이상일 때만 할지 */
  riskWhenEmployees30?: boolean;
}

export interface EvidenceCheck {
  id: string;
  label: string;
  /** 확인됨 판정에 꼭 필요한 증빙 */
  required?: boolean;
  /** 여러 하위 항목으로 나눠 판정하는 문항에서 이 증빙이 속한 하위 항목 */
  part?: string;
  /** 파일을 올리면 AI가 요건과 대조하는 증빙 (MVP 서류 5종) */
  reviewable?: boolean;
}

export interface FactCheck {
  question: string;
  options: Array<{ id: string; label: string }>;
  noneLabel: string;
  /** 모두 해당 없을 때 저장할 비적용 사유 */
  naReason: string;
  /** 하나라도 해당하면: 바로 미구축 또는 증빙 체크로 판정 */
  ifPresent: 'NOT_BUILT' | 'evaluate';
}

export interface ExtraQuestion {
  id: string;
  text: string;
  /** 이 질문을 함께 묻는 1차 선택지 */
  appliesTo: string[];
  choices: Array<{ id: string; label: string; status?: Exclude<Status, 'NOT_APPLICABLE' | 'CONFIRMED'>; risk?: string }>;
}

export interface NumberField {
  key: string;
  label: string;
  unit: string;
}

/** 대기와 소음, 용수와 폐수처럼 하위 항목을 따로 판정한 뒤 합치는 문항 */
export interface ItemPart {
  id: string;
  label: string;
  /** all: 모든 증빙이 있어야 확인됨, any: 하나만 있어도 확인됨 */
  mode: 'all' | 'any';
  /** 이 선택지를 고르면 이 하위 항목만 비적용 */
  notApplicableWhen?: string;
  naReason?: string;
}

/** 판정 기준표 한 줄 (공급망 대응 K-ESG 기초 진단항목) */
export interface CriteriaItem {
  /** 분류번호, 예: E-1-3 */
  id: string;
  area: Area;
  /** 영역 안의 범주, 예: 환경경영 체계 */
  category: string;
  title: string;
  checkType: CheckType;
  /** 일상 언어로 바꾼 스크리닝 질문. 따로 묻지 않는 항목은 빈 문자열 */
  question: string;
  help?: string;
  choices: Choice[];
  checks: EvidenceCheck[];
  /** 증빙 체크 위에 보여 줄 문장 */
  checksPrompt?: string;
  /** 증빙 체크로 판정할 때 증빙이 하나도 없으면 */
  noneChecked: 'PARTIAL' | 'NOT_BUILT';
  /** 이 증빙들만 부분확인으로 인정한다. 없으면 아무 증빙이나 */
  partialIf?: string[];
  /** 확인됨이면서 이 증빙까지 있으면 덧붙일 설명 */
  bonus?: { check: string; text: string };
  factCheck?: FactCheck;
  extra?: ExtraQuestion;
  numbers?: NumberField[];
  parts?: ItemPart[];
  /** 따로 묻지 않고 다른 항목의 판정을 따르는 항목 */
  derivedFrom?: string;
  confirmedCondition: string;
  requiredEvidence: string;
  notApplicable: string;
  improvement: string;
  saq: string;
  period: string;
  note?: string;
}

/** AI 증빙 검토 결과. AI는 요건마다 읽은 내용을 표시하고, 충족 여부는 서버 규칙이 정한다. */
export type EvidenceVerdict = 'MET' | 'PARTIAL' | 'NOT_MET' | 'WRONG_DOCUMENT';
export type EvidenceReviewStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface EvidenceRequirementResult {
  id: string;
  label: string;
  status: 'MET' | 'NOT_MET' | 'UNCLEAR';
  detail: string;
  location: string;
}

export interface EvidenceResult {
  verdict: EvidenceVerdict;
  document_type_ok: boolean;
  detected_document: string;
  company_name_found: string | null;
  company_match: 'MATCH' | 'MISMATCH' | 'NOT_FOUND' | 'NOT_CHECKED';
  period: string | null;
  requirements: EvidenceRequirementResult[];
  summary: string;
  notes: string[];
}

export interface EvidenceState {
  reviewId: string;
  status: EvidenceReviewStatus;
  fileNames: string[];
  result: EvidenceResult | null;
  errorMessage: string | null;
  /** 사용자가 검토 결과를 판정에 반영했는지. AI가 혼자 상태를 확정하지 않도록 반영은 사용자가 고른다. */
  applied: boolean;
}

export interface Answer {
  choiceId: string;
  /** 갖고 있다고 체크한 증빙 id */
  checks: string[];
  /** 사실 확인 질문에서 체크한 항목 id. 모두 해당 없으면 ['none'] */
  facts: string[];
  extra?: string;
  /** 숫자 입력값 */
  values: Record<string, string>;
  note?: string;
  /** 증빙 id별 AI 서류 검토 */
  evidence?: Record<string, EvidenceState>;
}

export interface ItemResult {
  itemId: string;
  /** 아직 답을 끝내지 않았으면 null */
  status: Status | null;
  reason: string;
  /** 확인됨이 되려면 더 필요한 필수 증빙 */
  missing: string[];
  risk?: string;
  naReason?: string;
  /** 보유 연수, 재해율처럼 함께 보여 줄 값 */
  level?: string;
  /** 확인됨의 근거: AI가 서류로 확인한 것인지, 체크만 한 자가 응답인지 */
  basis?: 'AI' | 'MIXED' | 'SELF';
  /** 판정에 반영한 AI 증빙 검토에서 빠진 요건 */
  aiNotes?: string[];
}

export type View = 'survey' | 'summary';
