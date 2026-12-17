import { Link, Navigate, Route, Routes } from 'react-router-dom'
import Workspace from './rewrite/Workspace'

const previousRoutes = ['check', 'new', 'runs', 'history', 'rules']

export default function App() {
  return (
    <Routes>
      <Route index element={<Workspace />} />
      {previousRoutes.map(path =>
        <Route key={path} path={path + '/*'} element={<Navigate to="/" replace />} />
      )}
      <Route path="*" element={
        <main className="page narrow">
          <p className="eyebrow">404</p>
          <h1>页面不存在</h1>
          <Link className="button" to="/">返回首页</Link>
        </main>
      } />
    </Routes>
  )
}
