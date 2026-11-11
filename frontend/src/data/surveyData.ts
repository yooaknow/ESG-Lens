import type { Area, CheckType, CompanyProfile, ProfileField, Status } from '../types';

export const AREA_LABEL: Record<Area, string> = {
  E: '환경 (E)',
  S: '사회 (S)',
  G: '지배구조 (G)',
};

export const AREA_ORDER: Area[] = ['E', 'S', 'G'];

export const STATUS_ORDER: Status[] = ['CONFIRMED', 'PARTIAL', 'NOT_BUILT', 'NOT_APPLICABLE', 'NEEDS_CHECK'];

export const STATUS_LABEL: Record<Status, string> = {
  CONFIRMED: '확인됨',
  PARTIAL: '부분확인',
  NOT_BUILT: '미구축',
  NOT_APPLICABLE: '비적용',
  NEEDS_CHECK: '확인필요',
};

/** 상태 이름에 조사 ‘으로/로’를 붙인 형태 */
export const STATUS_AS: Record<Status, string> = {
  CONFIRMED: '확인됨으로',
  PARTIAL: '부분확인으로',
  NOT_BUILT: '미구축으로',
  NOT_APPLICABLE: '비적용으로',
  NEEDS_CHECK: '확인필요로',
};

export const STATUS_HELP: Record<Status, string> = {
  CONFIRMED: '기본 요건과 필수 증빙을 갖춰 원청 서면진단에 ‘예’라고 답하고 첨부할 수 있습니다.',
  PARTIAL: '활동은 있지만 필수 증빙 일부가 없거나 정량 데이터가 부족합니다.',
  NOT_BUILT: '기본 요건을 갖추지 못했습니다.',
  NOT_APPLICABLE: '법이나 사업 구조상 해당하지 않아 충족률 계산에서 뺍니다.',
  NEEDS_CHECK: '모르거나 담당자 확인이 필요한 항목입니다. 내보내기 전에 해소해 주세요.',
};

export const CHECK_TYPE_LABEL: Record<CheckType, string> = {
  STAGE: '단계형',
  REQUIREMENT: '선택형',
  TREND: '추세형',
};

export const PROFILE_FIELDS: ProfileField[] = [
  {
    key: 'industry',
    label: '업종',
    help: '진단 기준은 업종 공통인 공급망 대응 K-ESG입니다.',
    options: [
      { value: 'AUTO_PARTS', label: '자동차 부품 제조' },
      { value: 'ELECTRONICS_PARTS', label: '전자 부품 제조' },
      { value: 'METAL_MACHINING', label: '금속 및 기계 가공' },
      { value: 'OTHER_MANUFACTURING', label: '그 밖의 제조업' },
    ],
  },
  {
    key: 'employees',
    label: '상시 근로자 수',
    help: '30인 이상이면 노사협의회 설치 같은 법정 의무를 함께 안내합니다.',
    options: [
      { value: 'UNDER_30', label: '30인 미만' },
      { value: 'FROM_30_TO_49', label: '30~49인' },
      { value: 'FROM_50_TO_299', label: '50~299인' },
      { value: 'OVER_300', label: '300인 이상' },
    ],
  },
  {
    key: 'listing',
    label: '상장 여부',
    help: '결과 화면과 내보내기 자료에 함께 기록합니다.',
    options: [
      { value: 'LISTED', label: '상장' },
      { value: 'UNLISTED', label: '비상장' },
    ],
  },
  {
    key: 'client',
    label: '주요 원청',
    help: 'ESG 서면진단이나 자료 요청을 보내는 고객사입니다.',
    options: [
      { value: 'DOMESTIC_AUTO', label: '국내 완성차 계열' },
      { value: 'GLOBAL_AUTO', label: '해외 완성차' },
      { value: 'ELECTRONICS', label: '전자 대기업' },
      { value: 'OTHER', label: '그 밖의 원청' },
    ],
  },
];

export function isProfileComplete(profile: CompanyProfile): boolean {
  return Boolean(profile.name?.trim()) && PROFILE_FIELDS.every((field) => profile[field.key] !== null);
}

export function profileLabel(field: ProfileField['key'], value: string | null): string {
  const def = PROFILE_FIELDS.find((f) => f.key === field);
  return def?.options.find((o) => o.value === value)?.label ?? '-';
}

/** 상시 근로자 30인 이상인지. 노사협의회 설치 의무 안내에 쓴다. */
export function hasThirtyOrMore(profile: CompanyProfile): boolean {
  return profile.employees !== null && profile.employees !== 'UNDER_30';
}
