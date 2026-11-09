import { useEffect, useState } from 'react';
import { Header, type Route } from './components/Header';
import { ReportAnalysisPage } from './pages/ReportAnalysisPage';
import { SurveyPage } from './pages/SurveyPage';

const routeFromHash = (): Route => (window.location.hash.startsWith('#/report') ? 'report' : 'survey');

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash);

  useEffect(() => {
    const onChange = () => {
      setRoute(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return (
    <div className="app">
      <Header active={route} />
      {route === 'report' ? <ReportAnalysisPage /> : <SurveyPage />}
    </div>
  );
}
