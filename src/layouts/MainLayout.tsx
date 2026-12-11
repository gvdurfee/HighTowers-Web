import { useEffect, useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { ClearAllDataDialog } from '@/components/ClearAllDataDialog'
import { db } from '@/db/schema'
import { clearAllMissionData } from '@/services/clearAllMissionData'
import { confirmLeaveOffsetPlan } from '@/services/offsetPlanLeaveGuard'

type DetailView =
  | 'workflow'
  | 'flight-plans'
  | 'coordinator-survey'
  | 'tower-analysis'
  | 'map'
  | 'report-form'
  | 'export'
  | 'new-flight-plan'

const baseUrl = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`
/** Public folder asset; must include Vite base (e.g. /HighTowers-Web/ on GitHub Pages). */
const NM_WING_LOGO_SRC = `${baseUrl}nm-wing-logo.png`

const routeMap: Record<DetailView, string> = {
  workflow: '/workflow',
  'flight-plans': '/flight-plans',
  'coordinator-survey': '/coordinator/survey',
  'tower-analysis': '/tower-analysis',
  map: '/map',
  'report-form': '/report-form',
  export: '/export',
  'new-flight-plan': '/flight-plans/new',
}

export function MainLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1180
  )
  useEffect(() => {
    const fitTablet = () => {
      if (window.innerWidth < 1180) setSidebarCollapsed(true)
    }
    window.addEventListener('resize', fitTablet)
    return () => window.removeEventListener('resize', fitTablet)
  }, [])
  const [clearOpen, setClearOpen] = useState(false)
  const [clearCounts, setClearCounts] = useState({ missions: 0, teamPlans: 0 })

  const nav = (view: DetailView) => {
    const target = routeMap[view]
    if (location.pathname !== target && !confirmLeaveOffsetPlan()) return
    navigate(target)
  }

  const isActive = (view: DetailView) => {
    const path = routeMap[view]
    if (view === 'export') {
      return location.pathname === '/export'
    }
    if (path === '/flight-plans') {
      return location.pathname === '/flight-plans' || location.pathname.startsWith('/flight-plans/')
    }
    if (path === '/coordinator/survey') {
      return location.pathname.startsWith('/coordinator/survey')
    }
    return location.pathname.startsWith(path)
  }

  const label = (text: string) => (
    <span className={sidebarCollapsed ? 'sr-only' : undefined}>{text}</span>
  )

  const navButton = (active: boolean) =>
    `w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
      active
        ? 'bg-white/15 text-cap-yellow font-medium ring-1 ring-cap-yellow/40'
        : 'text-white/90 hover:bg-white/10'
    }`

  return (
    <>
    <div className="flex h-screen min-h-0 bg-cap-ultramarine">
      {/* Sidebar */}
      <aside
        className={`flex flex-col bg-black/25 border-r border-white/15 backdrop-blur-sm transition-all ${
          sidebarCollapsed ? 'w-14' : 'w-64'
        }`}
      >
        <div className="flex items-center justify-between h-14 px-3 border-b border-white/10 shrink-0 gap-2">
          {!sidebarCollapsed ? (
            <>
              <h1 className="text-lg font-bold text-white tracking-tight shrink-0">
                High<span className="text-cap-yellow">Towers</span>
              </h1>
              <div className="flex flex-1 items-center justify-center min-w-0 px-1">
                <img
                  src={NM_WING_LOGO_SRC}
                  alt="New Mexico Wing, Civil Air Patrol"
                  className="h-9 w-auto max-w-[4.5rem] object-contain"
                />
              </div>
            </>
          ) : (
            <span className="flex-1" aria-hidden />
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="p-2 rounded-md text-white/90 hover:bg-white/10 shrink-0"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <span aria-hidden>{sidebarCollapsed ? '→' : '←'}</span>
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto py-2 min-h-0">
          <ul className="space-y-0.5">
            <li className="px-2 py-1">
              <span className="text-[11px] font-semibold text-cap-yellow/90 uppercase tracking-wider px-3 py-2 block">
                {!sidebarCollapsed && 'Getting Started'}
              </span>
              <button
                type="button"
                onClick={() => nav('workflow')}
                className={navButton(isActive('workflow'))}
              >
                <span aria-hidden>📋</span>
                {label('Workflow Guide')}
              </button>
            </li>
            <li className="px-2 py-1">
              <span className="text-[11px] font-semibold text-cap-yellow/90 uppercase tracking-wider px-3 py-2 block">
                {!sidebarCollapsed && 'Mission Planning'}
              </span>
              <button
                type="button"
                onClick={() => nav('flight-plans')}
                className={navButton(isActive('flight-plans') || isActive('new-flight-plan'))}
              >
                <span aria-hidden>✈️</span>
                {label('Flight Plans')}
              </button>
              <button
                type="button"
                onClick={() => nav('coordinator-survey')}
                className={navButton(isActive('coordinator-survey'))}
              >
                <span aria-hidden>🧭</span>
                {label('Team Dispatch')}
              </button>
            </li>
            <li className="px-2 py-1">
              <span className="text-[11px] font-semibold text-cap-yellow/90 uppercase tracking-wider px-3 py-2 block">
                {!sidebarCollapsed && 'Mission Execution'}
              </span>
              <button
                type="button"
                onClick={() => nav('tower-analysis')}
                className={navButton(isActive('tower-analysis'))}
              >
                <span aria-hidden>📷</span>
                {label('Tower Data Analysis')}
              </button>
              <button
                type="button"
                onClick={() => nav('map')}
                className={navButton(isActive('map'))}
              >
                <span aria-hidden>🗺️</span>
                {label('Map View')}
              </button>
            </li>
            <li className="px-2 py-1">
              <span className="text-[11px] font-semibold text-cap-yellow/90 uppercase tracking-wider px-3 py-2 block">
                {!sidebarCollapsed && 'Reporting'}
              </span>
              <button
                type="button"
                onClick={() => nav('report-form')}
                className={navButton(isActive('report-form'))}
              >
                <span aria-hidden>📄</span>
                {label('Air Force Report Form')}
              </button>
              <button
                type="button"
                onClick={() => nav('export')}
                className={navButton(isActive('export'))}
              >
                <span aria-hidden>📤</span>
                {label('Export Reported Data')}
              </button>
            </li>
            <li className="px-2 py-1 mt-4 border-t border-white/10 pt-2">
              <span className="text-[11px] font-semibold text-cap-yellow/90 uppercase tracking-wider px-3 py-2 block">
                {!sidebarCollapsed && 'Data'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const [missions, teamPlans] = await Promise.all([db.missions.count(), db.teamPlans.count()])
                  setClearCounts({ missions, teamPlans })
                  setClearOpen(true)
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm text-cap-pimento hover:bg-white/10 border border-transparent hover:border-cap-pimento/40"
              >
                <span aria-hidden>🗑️</span>
                {label('Clear All Data')}
              </button>
              {sidebarCollapsed && (
                <div className="flex justify-center pt-2 pb-1">
                  <img
                    src={NM_WING_LOGO_SRC}
                    alt="New Mexico Wing, Civil Air Patrol"
                    className="w-11 h-auto object-contain"
                  />
                </div>
              )}
            </li>
          </ul>
        </nav>
      </aside>
      {/* Main content */}
      <main className="flex-1 flex flex-col min-h-0 overflow-auto bg-cap-ultramarine">
        <Outlet />
      </main>
    </div>
    {clearOpen && (
      <ClearAllDataDialog
        missionCount={clearCounts.missions}
        teamPlanCount={clearCounts.teamPlans}
        onCancel={() => setClearOpen(false)}
        onConfirm={() => {
          void clearAllMissionData().then(() => {
            setClearOpen(false)
            navigate('/workflow')
            window.location.reload()
          })
        }}
      />
    )}
    </>
  )
}
