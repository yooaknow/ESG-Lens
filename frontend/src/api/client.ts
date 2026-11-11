export type JobStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
export type Severity = 'HIGH' | 'MEDIUM' | 'LOW';
export type Category = 'E' | 'S' | 'G' | 'ETC';

export interface Company {
  id: number;
  name: string;
  industry: string | null;
  listing: string | null;
  employees: string | null;
  created_at: string;
}

export type SourceType = 'PDF' | 'TEXT';

export interface Report {
  id: number;
  company_id: number;
  title: string;
  report_year: number;
  original_filename: string;
  file_size: number;
  page_count: number;
  uploaded_at: string;
  /** PDF: 보고서 파일, TEXT: 붙여넣은 문안 (예전 기록에는 없을 수 있다) */
  source_type?: SourceType;
}

export type SurveyStatus = 'CONFIRMED' | 'PARTIAL' | 'NOT_BUILT' | 'NOT_APPLICABLE' | 'NEEDS_CHECK';

export interface SurveyResponseBody {
  criteria_version: string;
  profile: Record<string, string | null>;
  answers: Record<
    string,
    { choice_id: string; checks: string[]; facts: string[]; extra: string | null; values: Record<string, string>; note: string }
  >;
  results: Array<{ item_id: string; status: SurveyStatus | null; reason: string }>;
}

export interface SurveyResponse extends SurveyResponseBody {
  id: string;
  created_at: string;
  updated_at: string;
  summary: {
    total: number;
    answered: number;
    counts: Record<SurveyStatus, number>;
    fulfillment_rate: number | null;
    progress_rate: number;
  };
}

export interface JobEvent {
  event_type: string;
  message: string;
  created_at: string;
}

export interface Job {
  id: number;
  report_id: number;
  status: JobStatus;
  detector_version: string;
  sentence_count: number | null;
  finding_count: number | null;
  error_code: string | null;
  error_message: string | null;
  ai_status: 'REVIEWED' | 'SKIPPED' | 'FAILED' | null;
  ai_model: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  events: JobEvent[];
}

export interface Finding {
  id: number;
  page: number;
  sentence_index: number;
  sentence: string;
  category: Category;
  severity: Severity;
  risk_type: string;
  risk_types: string[];
  matched_terms: string[];
  reason: string;
  guidance: string;
  has_quantitative_evidence: boolean;
  verification_status: string;
  ai_verdict: AiVerdict | null;
  ai_reason: string | null;
  ai_suggestion: string | null;
  ai_evidence_needed: string[] | null;
}

export type AiVerdict = 'LIKELY_GREENWASHING' | 'NEEDS_EVIDENCE' | 'ACCEPTABLE';

export interface FindingsResponse {
  job_id: number;
  report_title: string;
  source_type?: SourceType;
  sentence_count: number | null;
  summary: {
    total: number;
    by_severity: Partial<Record<Severity, number>>;
    by_category: Partial<Record<Category, number>>;
    by_ai_verdict: Partial<Record<AiVerdict, number>>;
  };
  items: Finding[];
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiRequestError(0, 'NETWORK_ERROR', '분석 서버에 연결할 수 없습니다. 서버가 켜져 있는지 확인해 주세요.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const error = body?.error;
    throw new ApiRequestError(
      res.status,
      error?.code ?? 'REQUEST_FAILED',
      error?.message ?? (res.status === 422 ? '입력값을 다시 확인해 주세요.' : '요청을 처리하지 못했습니다.'),
    );
  }
  return body as T;
}

export const api = {
  createCompany: (payload: { name: string; industry?: string | null; listing?: string | null; employees?: string | null }) =>
    request<Company>('/companies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadReport: (companyId: number, file: File, title: string, reportYear: number) => {
    const form = new FormData();
    form.append('file', file);
    form.append('title', title);
    form.append('report_year', String(reportYear));
    return request<Report>(`/companies/${companyId}/reports`, { method: 'POST', body: form });
  },

  submitText: (companyId: number, title: string, text: string) =>
    request<Report>(`/companies/${companyId}/text-submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, text }),
    }),

  createSurveyResponse: (body: SurveyResponseBody) =>
    request<SurveyResponse>('/survey-responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  updateSurveyResponse: (id: string, body: SurveyResponseBody) =>
    request<SurveyResponse>(`/survey-responses/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  createJob: (reportId: number) => request<Job>(`/reports/${reportId}/analysis-jobs`, { method: 'POST' }),

  getJob: (jobId: number) => request<Job>(`/analysis-jobs/${jobId}`),

  getFindings: (jobId: number) => request<FindingsResponse>(`/analysis-jobs/${jobId}/findings`),
};
