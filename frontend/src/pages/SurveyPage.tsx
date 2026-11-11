import { CompanyInfoStep } from '../components/CompanyInfoStep';
import { InterviewChat } from '../components/InterviewChat';
import { ProgressPanel } from '../components/ProgressPanel';
import { SummaryView } from '../components/SummaryView';
import { useSurvey } from '../hooks/useSurvey';

export function SurveyPage() {
  const survey = useSurvey();
  const { currentItem, items, view, step } = survey;
  const isSummary = view === 'summary';

  return (
    // 진단 중에는 페이지가 스크롤되지 않고 한 화면 안에 모두 보이도록 높이를 맞춘다. 결과 화면은 길어서 평소처럼 스크롤한다.
    <main className={isSummary ? 'page' : 'page page--fit'}>
      <div className="page__head">
        <div>
          <p className="breadcrumb">
            <span>ESG 진단</span>
            <span aria-hidden="true">›</span>
            <span>{isSummary ? '진단 결과' : '증빙 진단'}</span>
          </p>
          <h1>{isSummary ? '원청 점검 대비 진단 결과' : '공급망 대응 K-ESG 증빙 진단'}</h1>
          <p className="page__lead">
            {isSummary
              ? '항목별 상태와 충족률을 확인하고, 필요한 증빙과 보강 과제를 정리합니다.'
              : '원청이 실제로 묻는 기초 25개 항목을 쉬운 질문으로 확인합니다. 답은 선택지와 증빙 체크로 고르고, 상태는 규칙으로 정합니다.'}
          </p>
        </div>
        <span className="pill">예상 소요 시간 약 20분</span>
      </div>

      <div className="layout">
        {isSummary ? (
          <SummaryView
            profile={survey.profile}
            items={items}
            answers={survey.answers}
            results={survey.results}
            serverId={survey.serverId}
            sync={survey.sync}
            onEdit={survey.goTo}
          />
        ) : currentItem ? (
          <InterviewChat
            profile={survey.profile}
            items={items}
            answers={survey.answers}
            results={survey.results}
            step={step}
            savedAt={survey.savedAt}
            sync={survey.sync}
            onSelect={survey.selectChoice}
            onToggleCheck={survey.toggleCheck}
            onToggleFact={survey.toggleFact}
            onExtra={survey.setExtra}
            onValue={survey.setValue}
            onNote={survey.setNote}
            onUploadEvidence={survey.uploadEvidence}
            onApplyEvidence={survey.applyEvidence}
            onRemoveEvidence={survey.removeEvidence}
            onJump={survey.goTo}
            onPrev={survey.prev}
            onNext={survey.next}
          />
        ) : (
          <CompanyInfoStep
            profile={survey.profile}
            complete={survey.profileComplete}
            questionCount={items.length}
            onChange={survey.setProfileField}
            onNext={survey.next}
          />
        )}

        <ProgressPanel
          view={view}
          step={step}
          profileComplete={survey.profileComplete}
          items={items}
          answers={survey.answers}
          results={survey.results}
          onJump={survey.goTo}
        />
      </div>
    </main>
  );
}
