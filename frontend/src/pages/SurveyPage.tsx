import { CompanyInfoStep } from '../components/CompanyInfoStep';
import { InterviewChat } from '../components/InterviewChat';
import { ProgressPanel } from '../components/ProgressPanel';
import { SummaryView } from '../components/SummaryView';
import { useSurvey } from '../hooks/useSurvey';

export function SurveyPage() {
  const survey = useSurvey();
  const { currentQuestion: question, questions, view, step } = survey;
  const isSummary = view === 'summary';

  return (
    // 진단 중에는 페이지가 스크롤되지 않고 한 화면 안에 모두 보이도록 높이를 맞춘다. 응답 요약은 길어서 평소처럼 스크롤한다.
    <main className={isSummary ? 'page' : 'page page--fit'}>
      <div className="page__head">
        <div>
          <p className="breadcrumb">
            <span>ESG 진단</span>
            <span aria-hidden="true">›</span>
            <span>{isSummary ? '응답 요약' : '진단 설문'}</span>
          </p>
          <h1>{isSummary ? 'ESG 진단 응답 요약' : 'K-ESG 기반 ESG 진단 설문'}</h1>
          <p className="page__lead">
            {isSummary
              ? '선택한 응답을 K-ESG 진단항목별로 모아 보고, 보완이 필요한 항목을 확인합니다.'
              : '진단 도우미가 한 번에 한 가지씩 묻고, 답은 선택지를 눌러서 고릅니다. 고른 답은 K-ESG 진단항목 기준으로 정리됩니다.'}
          </p>
        </div>
        <span className="pill">예상 소요 시간 약 10분</span>
      </div>

      <div className="layout">
        {isSummary ? (
          <SummaryView profile={survey.profile} questions={questions} answers={survey.answers} onEdit={survey.goTo} />
        ) : question ? (
          <InterviewChat
            profile={survey.profile}
            questions={questions}
            answers={survey.answers}
            step={step}
            savedAt={survey.savedAt}
            onSelect={survey.selectChoice}
            onValue={survey.setValue}
            onNote={survey.setNote}
            onJump={survey.goTo}
            onPrev={survey.prev}
            onNext={survey.next}
          />
        ) : (
          <CompanyInfoStep
            profile={survey.profile}
            complete={survey.profileComplete}
            questionCount={questions.length}
            onChange={survey.setProfileField}
            onNext={survey.next}
          />
        )}

        <ProgressPanel
          view={view}
          step={step}
          profileComplete={survey.profileComplete}
          questions={questions}
          excluded={survey.excluded}
          answers={survey.answers}
          onJump={survey.goTo}
        />
      </div>
    </main>
  );
}
