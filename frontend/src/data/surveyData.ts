import type { Area, CompanyProfile, ProfileField, Question, Readiness } from '../types';

export const AREA_LABEL: Record<Area, string> = {
  E: '환경 (E)',
  S: '사회 (S)',
  G: '지배구조 (G)',
};

export const AREA_ORDER: Area[] = ['E', 'S', 'G'];

export const READINESS_LABEL: Record<Readiness, string> = {
  READY: '준비됨',
  PARTIAL: '보완 필요',
  NONE: '미대응',
  UNKNOWN: '확인 필요',
};

export const PROFILE_FIELDS: ProfileField[] = [
  {
    key: 'industry',
    label: '업종',
    help: '업종에 따라 환경 문항 구성이 달라집니다.',
    options: [
      { value: 'MANUFACTURING', label: '제조업' },
      { value: 'CONSTRUCTION', label: '건설업' },
      { value: 'SERVICE', label: '도소매 및 서비스업' },
      { value: 'IT', label: '정보통신업' },
      { value: 'OTHER', label: '기타' },
    ],
  },
  {
    key: 'listing',
    label: '상장 여부',
    help: '상장사는 이사회 관련 문항이 추가됩니다.',
    options: [
      { value: 'LISTED', label: '상장' },
      { value: 'UNLISTED', label: '비상장' },
    ],
  },
  {
    key: 'employees',
    label: '상시 근로자 수',
    help: '규모에 따라 산업재해 문항 포함 여부가 정해집니다.',
    options: [
      { value: 'UNDER_50', label: '50인 미만' },
      { value: 'FROM_50_TO_299', label: '50~299인' },
      { value: 'OVER_300', label: '300인 이상' },
    ],
  },
  {
    key: 'supplier',
    label: '대기업 협력사 여부',
    help: '원청의 ESG 평가나 실사 요청을 받는 기업인지 확인합니다.',
    options: [
      { value: 'YES', label: '협력사임' },
      { value: 'NO', label: '해당 없음' },
    ],
  },
];

const UNKNOWN_CHOICE = { id: 'unknown', label: '잘 모르겠음', readiness: 'UNKNOWN' as const };

const isHeavyIndustry = (p: CompanyProfile) =>
  p.industry === 'MANUFACTURING' || p.industry === 'CONSTRUCTION';

export const QUESTIONS: Question[] = [
  {
    id: 'e-goal',
    area: 'E',
    topic: '환경경영 목표',
    kesgItem: '환경경영 목표 수립',
    text: '회사의 환경경영 목표(온실가스 감축, 에너지 절감 등)를 문서로 정해 두었나요?',
    help: '경영방침이나 사업계획서에 목표와 기한이 적혀 있으면 문서로 수립한 것으로 봅니다.',
    choices: [
      {
        id: 'documented',
        label: '목표와 이행 계획을 문서로 수립함',
        readiness: 'READY',
        followUps: [{ kind: 'evidence', key: 'doc', label: '관련 문서 첨부' }],
      },
      { id: 'informal', label: '목표는 있으나 문서로 정리하지 않음', readiness: 'PARTIAL' },
      { id: 'none', label: '별도의 환경 목표가 없음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'e-ghg',
    area: 'E',
    topic: '온실가스 배출',
    kesgItem: '온실가스 배출량 (Scope 1, 2)',
    text: '사업장의 온실가스 배출량을 측정하고 있나요?',
    help: '연료 사용(Scope 1)과 구매 전력 사용(Scope 2)에서 나오는 배출량을 말합니다.',
    choices: [
      {
        id: 'verified',
        label: '측정하고 외부 검증까지 받음',
        readiness: 'READY',
        followUps: [
          { kind: 'number', key: 'amount', label: '최근 연도 배출량', unit: 'tCO2eq', placeholder: '예: 1240' },
          { kind: 'evidence', key: 'doc', label: '검증 의견서 첨부' },
        ],
      },
      {
        id: 'internal',
        label: '내부에서 측정하고 기록만 함',
        readiness: 'PARTIAL',
        followUps: [
          { kind: 'number', key: 'amount', label: '최근 연도 배출량', unit: 'tCO2eq', placeholder: '예: 1240' },
          { kind: 'evidence', key: 'doc', label: '산정 자료 첨부 (선택)' },
        ],
      },
      { id: 'none', label: '측정하지 않음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'e-energy',
    area: 'E',
    topic: '에너지 사용',
    kesgItem: '에너지 사용량',
    text: '전기, 가스 등 에너지 사용량을 정기적으로 집계하고 있나요?',
    help: '고지서를 모아 두는 데 그치지 않고 월별 또는 연도별로 합산해 관리하는지 확인합니다.',
    choices: [
      {
        id: 'monthly',
        label: '월별로 집계하고 절감 목표와 비교함',
        readiness: 'READY',
        followUps: [{ kind: 'number', key: 'amount', label: '최근 연도 전력 사용량', unit: 'MWh' }],
      },
      { id: 'bill', label: '고지서로 사용량만 확인함', readiness: 'PARTIAL' },
      { id: 'none', label: '따로 관리하지 않음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'e-waste',
    area: 'E',
    topic: '폐기물 관리',
    kesgItem: '폐기물 배출량 및 재활용 비율',
    text: '사업장에서 나오는 폐기물 배출량과 재활용량을 기록하고 있나요?',
    help: '올바로시스템 등에 신고한 폐기물 처리 실적이 있으면 기록하고 있는 것으로 봅니다.',
    appliesTo: { label: '제조업, 건설업 대상', test: isHeavyIndustry },
    choices: [
      {
        id: 'both',
        label: '배출량과 재활용량을 모두 기록함',
        readiness: 'READY',
        followUps: [{ kind: 'number', key: 'ratio', label: '재활용 비율', unit: '%' }],
      },
      { id: 'amount-only', label: '배출량만 기록함', readiness: 'PARTIAL' },
      { id: 'none', label: '기록하지 않음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'e-violation',
    area: 'E',
    topic: '환경 법규 준수',
    kesgItem: '환경 법/규제 위반',
    text: '최근 3년간 환경 관련 법규를 위반해 행정처분이나 과태료를 받은 적이 있나요?',
    help: '그린워싱 검증 단계에서 공정거래위원회, 환경부 제재 이력과 대조하는 항목입니다.',
    choices: [
      { id: 'clean', label: '위반 이력 없음', readiness: 'READY' },
      {
        id: 'resolved',
        label: '위반 이력이 있으나 개선 조치를 마침',
        readiness: 'PARTIAL',
        followUps: [
          { kind: 'text', key: 'action', label: '개선 조치 내용', placeholder: '예: 2025년 대기배출시설 개선 완료' },
        ],
      },
      {
        id: 'ongoing',
        label: '위반 이력이 있고 조치 중임',
        readiness: 'NONE',
        followUps: [{ kind: 'text', key: 'action', label: '진행 중인 조치' }],
      },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 's-safety',
    area: 'S',
    topic: '안전보건 관리',
    kesgItem: '안전보건 추진체계',
    text: '안전보건 담당자를 지정하고 정기 점검과 교육을 하고 있나요?',
    help: '산업안전보건법에 따른 안전보건관리책임자 또는 담당자 지정 여부를 포함합니다.',
    choices: [
      {
        id: 'full',
        label: '담당자 지정, 정기 점검, 교육을 모두 운영함',
        readiness: 'READY',
        followUps: [{ kind: 'evidence', key: 'doc', label: '점검표 또는 교육 기록 첨부' }],
      },
      { id: 'partial', label: '일부만 운영함', readiness: 'PARTIAL' },
      { id: 'none', label: '운영하지 않음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 's-accident',
    area: 'S',
    topic: '산업재해',
    kesgItem: '산업재해율',
    text: '최근 1년간 산업재해 발생 건수를 집계하고 있나요?',
    help: '재해가 없었더라도 0건으로 집계하고 있다면 집계하는 것으로 봅니다.',
    appliesTo: {
      label: '제조업, 건설업 또는 50인 이상 대상',
      test: (p) => isHeavyIndustry(p) || p.employees === 'FROM_50_TO_299' || p.employees === 'OVER_300',
    },
    choices: [
      {
        id: 'with-plan',
        label: '건수를 집계하고 재발 방지 대책까지 기록함',
        readiness: 'READY',
        followUps: [{ kind: 'number', key: 'count', label: '최근 1년 재해 건수', unit: '건' }],
      },
      {
        id: 'count-only',
        label: '건수만 집계함',
        readiness: 'PARTIAL',
        followUps: [{ kind: 'number', key: 'count', label: '최근 1년 재해 건수', unit: '건' }],
      },
      { id: 'none', label: '집계하지 않음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 's-training',
    area: 'S',
    topic: '임직원 교육',
    kesgItem: '교육훈련비',
    text: '임직원 직무 교육이나 역량 개발 교육을 정기적으로 실시하고 있나요?',
    help: '법정 의무교육 외에 직무 교육과 역량 개발 교육을 말합니다.',
    choices: [
      {
        id: 'planned',
        label: '연간 계획을 세워 정기적으로 실시함',
        readiness: 'READY',
        followUps: [{ kind: 'number', key: 'hours', label: '1인당 연간 교육시간', unit: '시간' }],
      },
      { id: 'adhoc', label: '필요할 때만 실시함', readiness: 'PARTIAL' },
      { id: 'legal-only', label: '법정 의무교육만 실시함', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 's-supplychain',
    area: 'S',
    topic: '공급망 ESG 대응',
    kesgItem: '협력사 ESG 경영',
    text: '거래처(원청)의 ESG 평가나 실사 요청에 대응해 본 적이 있나요?',
    help: '설문 응답, 자료 제출, 현장 실사 대응을 모두 포함합니다.',
    appliesTo: { label: '대기업 협력사 대상', test: (p) => p.supplier === 'YES' },
    choices: [
      {
        id: 'managed',
        label: '자료를 제출하고 평가 결과까지 받아 관리함',
        readiness: 'READY',
        followUps: [{ kind: 'evidence', key: 'doc', label: '평가 결과 또는 제출 자료 첨부' }],
      },
      { id: 'submitted', label: '요청받은 자료만 제출함', readiness: 'PARTIAL' },
      { id: 'missed', label: '요청을 받았으나 대응하지 못함', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 's-privacy',
    area: 'S',
    topic: '정보보호',
    kesgItem: '정보보호 시스템 구축',
    text: '개인정보와 회사 정보자산을 보호하기 위한 정책과 담당자가 있나요?',
    help: '개인정보 처리방침, 접근 권한 관리, 보안 담당자 지정 여부를 확인합니다.',
    choices: [
      { id: 'full', label: '정책과 담당자가 있고 정기적으로 점검함', readiness: 'READY' },
      { id: 'partial', label: '정책과 담당자 중 하나만 있음', readiness: 'PARTIAL' },
      { id: 'none', label: '둘 다 없음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'g-ethics',
    area: 'G',
    topic: '윤리경영',
    kesgItem: '윤리규범 위반사항 공시',
    text: '윤리규범(행동강령)을 정하고 위반 사항을 관리하고 있나요?',
    help: '윤리규범 제정, 신고 채널 운영, 위반 사항 처리 기록을 확인합니다.',
    choices: [
      {
        id: 'managed',
        label: '규범과 신고 채널이 있고 처리 결과를 기록함',
        readiness: 'READY',
        followUps: [{ kind: 'evidence', key: 'doc', label: '윤리규범 문서 첨부' }],
      },
      { id: 'rule-only', label: '규범만 있고 운영 기록은 없음', readiness: 'PARTIAL' },
      { id: 'none', label: '윤리규범이 없음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'g-board-esg',
    area: 'G',
    topic: '이사회 ESG 안건',
    kesgItem: '이사회 내 ESG 안건 상정',
    text: '최근 1년간 이사회에 ESG 관련 안건을 보고하거나 의결한 적이 있나요?',
    appliesTo: { label: '상장사 대상', test: (p) => p.listing === 'LISTED' },
    choices: [
      {
        id: 'regular',
        label: '정기적으로 보고하고 의결함',
        readiness: 'READY',
        followUps: [{ kind: 'number', key: 'count', label: '최근 1년 ESG 안건 수', unit: '건' }],
      },
      { id: 'once', label: '한두 차례 보고만 함', readiness: 'PARTIAL' },
      { id: 'none', label: '없음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'g-outside-director',
    area: 'G',
    topic: '사외이사',
    kesgItem: '사외이사 비율',
    text: '이사회에 사외이사가 포함되어 있나요?',
    appliesTo: { label: '상장사 대상', test: (p) => p.listing === 'LISTED' },
    choices: [
      {
        id: 'majority',
        label: '사외이사가 과반임',
        readiness: 'READY',
        followUps: [{ kind: 'number', key: 'ratio', label: '사외이사 비율', unit: '%' }],
      },
      {
        id: 'minority',
        label: '사외이사가 있으나 과반은 아님',
        readiness: 'PARTIAL',
        followUps: [{ kind: 'number', key: 'ratio', label: '사외이사 비율', unit: '%' }],
      },
      { id: 'none', label: '사외이사가 없음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
  {
    id: 'g-audit',
    area: 'G',
    topic: '내부 감사',
    kesgItem: '내부 감사부서 설치',
    text: '내부 감사를 맡는 부서나 담당자가 있나요?',
    help: '감사 또는 감사위원회와 별도로 내부 감사 업무를 수행하는 조직을 말합니다.',
    choices: [
      { id: 'dedicated', label: '전담 부서가 있음', readiness: 'READY' },
      { id: 'shared', label: '다른 업무와 겸하는 담당자가 있음', readiness: 'PARTIAL' },
      { id: 'none', label: '없음', readiness: 'NONE' },
      UNKNOWN_CHOICE,
    ],
  },
];

export function isProfileComplete(profile: CompanyProfile): boolean {
  return PROFILE_FIELDS.every((field) => profile[field.key] !== null);
}

/** 기업 기본정보 분기 조건을 통과한 문항만 영역 순서대로 돌려준다. */
export function applicableQuestions(profile: CompanyProfile): Question[] {
  const included = QUESTIONS.filter((q) => !q.appliesTo || q.appliesTo.test(profile));
  return AREA_ORDER.flatMap((area) => included.filter((q) => q.area === area));
}

export function profileLabel(field: keyof CompanyProfile, value: string | null): string {
  const def = PROFILE_FIELDS.find((f) => f.key === field);
  return def?.options.find((o) => o.value === value)?.label ?? '-';
}
