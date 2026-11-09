export type Area = 'E' | 'S' | 'G';

/** 선택지가 뜻하는 대응 수준. 응답 요약과 보완 항목 정리에 쓴다. */
export type Readiness = 'READY' | 'PARTIAL' | 'NONE' | 'UNKNOWN';

export type Industry = 'MANUFACTURING' | 'CONSTRUCTION' | 'SERVICE' | 'IT' | 'OTHER';
export type Listing = 'LISTED' | 'UNLISTED';
export type EmployeeRange = 'UNDER_50' | 'FROM_50_TO_299' | 'OVER_300';
export type SupplierStatus = 'YES' | 'NO';

export interface CompanyProfile {
  industry: Industry | null;
  listing: Listing | null;
  employees: EmployeeRange | null;
  supplier: SupplierStatus | null;
}

export interface ProfileOption {
  value: string;
  label: string;
}

export interface ProfileField {
  key: keyof CompanyProfile;
  label: string;
  help: string;
  options: ProfileOption[];
}

export type FollowUp =
  | { kind: 'number'; key: string; label: string; unit: string; placeholder?: string }
  | { kind: 'text'; key: string; label: string; placeholder?: string }
  | { kind: 'evidence'; key: string; label: string; accept?: string };

export interface Choice {
  id: string;
  label: string;
  readiness: Readiness;
  followUps?: FollowUp[];
}

export interface Question {
  id: string;
  area: Area;
  topic: string;
  /** 응답을 연결할 K-ESG 진단항목 이름 */
  kesgItem: string;
  text: string;
  help?: string;
  choices: Choice[];
  /** 기업 기본정보에 따라 문항을 넣거나 뺄 때 쓰는 분기 조건 */
  appliesTo?: {
    label: string;
    test: (profile: CompanyProfile) => boolean;
  };
}

export interface Answer {
  choiceId: string;
  /** 후속 입력값. 키는 FollowUp.key, 증빙은 파일 이름을 담는다. */
  values: Record<string, string>;
  note?: string;
}

export type View = 'survey' | 'summary';
