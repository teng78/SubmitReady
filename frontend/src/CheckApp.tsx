import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import HomePage from './pages/HomePage'
import NewRunPage from './pages/NewRunPage'
import ProgressPage from './pages/ProgressPage'
import ReportPage from './pages/ReportPage'
import HistoryPage from './pages/HistoryPage'
import RulesPage from './pages/RulesPage'

// The archived checker stays independently testable outside the CodeShift app.
export default function CheckApp() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="check" element={<HomePage />} />
        <Route path="new" element={<NewRunPage />} />
        <Route path="runs/:id" element={<ProgressPage />} />
        <Route path="runs/:id/report" element={<ReportPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="rules" element={<RulesPage />} />
      </Route>
    </Routes>
  )
}
