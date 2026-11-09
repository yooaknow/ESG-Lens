import { Header } from './components/Header';
import { CompanyInfoStep } from './components/CompanyInfoStep';
import { QuestionStep } from './components/QuestionStep';
import { ProgressPanel } from './components/ProgressPanel';
import { SummaryView } from './components/SummaryView';
import { useSurvey } from './hooks/useSurvey';

export default function App() {
  const survey = useSurvey();
  const { currentQuestion: question, questions, view, step } = survey;

  const areaQuestions = question ? questions.filter((q) => q.area === question.area) : [];
  const isSummary = view === 'summary';

  return (
    <div className="app">
      <Header />
      <main className="page">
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
                : '질문마다 우리 회사 상황에 맞는 선택지를 고르면 응답이 K-ESG 진단항목 기준으로 정리됩니다.'}
            </p>
          </div>
          <span className="pill">예상 소요 시간 약 10분</span>
        </div>

        <div className="layout">
          {isSummary ? (
            <SummaryView profile={survey.profile} questions={questions} answers={survey.answers} onEdit={survey.goTo} />
          ) : question ? (
            <QuestionStep
              question={question}
              number={step}
              total={questions.length}
              areaIndex={areaQuestions.indexOf(question) + 1}
              areaTotal={areaQuestions.length}
              answer={survey.answers[question.id]}
              savedAt={survey.savedAt}
              isLast={step === survey.lastStep}
              onSelect={(choiceId) => survey.selectChoice(question.id, choiceId)}
              onValue={(key, value) => survey.setValue(question.id, key, value)}
              onNote={(note) => survey.setNote(question.id, note)}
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
    </div>
  );
}
