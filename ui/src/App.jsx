import React from 'react'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import { LayoutDashboard, Settings } from 'lucide-react'
import ProjectsDashboard from './pages/ProjectsDashboard'
import ProjectWorkspace from './pages/ProjectWorkspace'

function App() {
  return (
    <BrowserRouter>
      <div className="app-container">
        <header className="topbar">
          <LayoutDashboard size={24} color="var(--accent-primary)" />
          <h1>AI Content Factory <span style={{color: 'var(--text-secondary)', fontWeight: 'normal', fontSize: '1rem'}}>Control Center</span></h1>
          <div style={{flex: 1}} />
          <Link to="/" style={{color: 'var(--text-secondary)'}}><Settings size={20} /></Link>
        </header>
        <main className="main-content">
          <Routes>
            <Route path="/" element={<ProjectsDashboard />} />
            <Route path="/project/:id/*" element={<ProjectWorkspace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

export default App
