import { useEffect, useState } from 'react';
import { ApiRequestError, api, type FindingsResponse, type Job, type Report } from '../api/client';
import { FindingsView } from '../components/report/FindingsView';
import { JobStatusPanel } from '../components/report/JobStatusPanel';
import { UploadForm, type UploadValues } from '../components/report/UploadForm';
import { readSavedProfile } from '../hooks/useSurvey';
import { ActionButton } from '../seed-design/ui/action-button';
import { Callout } from '../seed-design/ui/callout';
import { ProgressCircle } from '../seed-design/ui/progress-circle';

const COMPANY_KEY = 'esg-lens:company';
const LAST_JOB_KEY = 'esg-lens:last-job';
const POLL_MS = 800;

interface StoredCompany {
  id: number;
  name: string;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장소를 쓸 수 없으면 새로고침 후 이어보기만 되지 않는다. */
  }
}

const message = (err: unknown) => (err instanceof ApiRequestError ? err.message : '요청을 처리하지 못했습니다.');

export function ReportAnalysisPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [findings, setFindings] = useState<FindingsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storedCompany = readJson<StoredCompany>(COMPANY_KEY);

  // 새로고침해도 마지막 분석 결과를 다시 보여 준다.
  useEffect(() => {
    const last = readJson<{ jobId: number; report: Report }>(LAST_JOB_KEY);
    if (!last) return;
    api
      .getJob(last.jobId)
      .then((j) => {
        setReport(last.report);
        setJob(j);
      })
      .catch(() => writeJson(LAST_JOB_KEY, null));
  }, []);

  // 분석은 서버에서 비동기로 진행되므로 끝날 때까지 상태를 주기적으로 조회한다.
  useEffect(() => {
    if (!job) return;
    if (job.status === 'COMPLETED') {
      if (!findings || findings.job_id !== job.id) {
        api.getFindings(job.id).then(setFindings).catch((err) => setError(message(err)));
      }
      return;
    }
    if (job.status === 'FAILED') return;
    const timer = window.setTimeout(() => {
      api.getJob(job.id).then(setJob).catch((err) => setError(message(err)));
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [job, findings]);

  const ensureCompany = async (name: string) => {
    if (storedCompany && storedCompany.name === name) return storedCompany.id;
    const profile = readSavedProfile();
    const company = await api.createCompany({
      name,
      industry: profile.industry,
      listing: profile.listing,
      employees: profile.employees,
    });
    writeJson(COMPANY_KEY, { id: company.id, name: company.name });
    return company.id;
  };

  const submit = async (values: UploadValues) => {
    setBusy(true);
    setError(null);
    setFindings(null);
    try {
      const companyId = await ensureCompany(values.companyName);
      const uploaded =
        values.mode === 'TEXT'
          ? await api.submitText(companyId, values.title, values.text)
          : await api.uploadReport(companyId, values.file, values.title, values.reportYear);
      setReport(uploaded);
      const created = await api.createJob(uploaded.id);
      setJob(created);
      writeJson(LAST_JOB_KEY, { jobId: created.id, report: uploaded });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setReport(null);
    setJob(null);
    setFindings(null);
    setError(null);
    writeJson(LAST_JOB_KEY, null);
  };

  const running = job && (job.status === 'PENDING' || job.status === 'PROCESSING');
  const done = job?.status === 'COMPLETED' && findings?.job_id === job.id;

  return (
    <main className="page">
      <div className="page__head">
        <div>
          <p className="breadcrumb">
            <span>문안 검사</span>
            <span aria-hidden="true">›</span>
            <span>{done ? '검사 결과' : '문안 입력'}</span>
          </p>
          <h1>{done ? '과장 표현 검사 결과' : '원청 제출 문안 검사'}</h1>
          <p className="page__lead">
            {done
              ? '위험도가 높은 문장부터 보여 줍니다. 강조된 표현과 판단 이유를 확인하고 증빙을 갖춘 표현으로 고쳐 주세요.'
              : '원청에 낼 ESG 답변이나 회사 소개 문구에서 증빙보다 부풀려진 표현이 있는지 제출 전에 점검합니다.'}
          </p>
        </div>
        <span className="pill">
          분석 기준 {job?.detector_version ?? 'rule-v0.1'}
          {job?.ai_status === 'REVIEWED' ? ` + ${job.ai_model}` : ''}
        </span>
      </div>

      <div className="layout">
        {done && job && findings ? (
          <FindingsView report={report} job={job} findings={findings} onReset={reset} />
        ) : job?.status === 'FAILED' ? (
          <section className="card summary">
            <h2>검사하지 못했습니다</h2>
            <Callout tone="critical" description={job.error_message ?? '알 수 없는 오류가 발생했습니다.'} />
            <ActionButton variant="brandSolid" size="medium" onClick={reset}>
              다시 시도
            </ActionButton>
          </section>
        ) : running ? (
          <section className="card summary loading-card" aria-live="polite">
            <ProgressCircle size="40" tone="brand" />
            <h2>문안을 검사하고 있습니다</h2>
            <p className="muted">{job.events[job.events.length - 1]?.message ?? '분석 대기 중입니다.'}</p>
          </section>
        ) : (
          <UploadForm
            defaultCompanyName={storedCompany?.name ?? readSavedProfile().name ?? ''}
            busy={busy}
            error={error}
            onSubmit={submit}
          />
        )}
        <JobStatusPanel report={report} job={job} />
      </div>
    </main>
  );
}
