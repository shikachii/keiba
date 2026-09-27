import { HashRouter, Route, Routes } from 'react-router-dom';
import { RaceListPage } from './pages/RaceListPage.tsx';
import { RaceDetailPage } from './pages/RaceDetailPage.tsx';
import { RulesLogPage } from './pages/RulesLogPage.tsx';
import { SummaryPage } from './pages/SummaryPage.tsx';
import { PerformancePage } from './pages/PerformancePage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';

export function App() {
  return (
    <HashRouter>
      <div className="app-container">
        <Routes>
          <Route path="/" element={<RaceListPage />} />
          <Route path="/races/:date/:dir" element={<RaceDetailPage />} />
          <Route path="/rules-log" element={<RulesLogPage />} />
          <Route path="/summary" element={<SummaryPage />} />
          <Route path="/performance" element={<PerformancePage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </div>
    </HashRouter>
  );
}
