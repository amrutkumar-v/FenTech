import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  CalendarClock,
  BookOpen,
  Wallet,
  FileBarChart,
  Settings,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Menu,
  X,
  CloudUpload,
  ShieldAlert,
  AlertCircle,
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSync } from '@/offline/sync'
import { isMockMode } from '@/api/provider'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { ThemeSwitcher } from '@/ui/ThemeSwitcher'
import { useQuery } from '@tanstack/react-query'
import { pendingCount } from '@/offline/db'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/collections', label: 'Collections', icon: CalendarClock },
  { to: '/cashbook', label: 'Cashbook', icon: Wallet },
  { to: '/transactions', label: 'Ledger', icon: BookOpen },
  { to: '/reports', label: 'Reports', icon: FileBarChart },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const MOBILE_NAV = NAV.slice(0, 5)

export function AppLayout() {
  const { user, logout, can } = useAuth()
  const { status, flush } = useSync()
  const navigate = useNavigate()
  const location = useLocation()
  const [drawer, setDrawer] = useState(false)

  const { data: pendingOpsCount } = useQuery({
    queryKey: ['sync-badge'],
    queryFn: () => pendingCount(),
    refetchInterval: 15000,
  })

  const showPending = (pendingOpsCount ?? 0) > 0 || status.conflicts > 0

  return (
    <div className="flex min-h-full bg-surface-sunken">
      {/* Desktop sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border-base bg-surface-raised lg:flex">
        <div className="flex h-14 items-center gap-2 border-b border-border-base px-4">
          <span className="flex size-7 items-center justify-center rounded-lg bg-violet-600 text-xs font-bold text-white shadow-violet">
            ₹
          </span>
          <span className="text-sm font-semibold tracking-tight text-violet-100 dark:text-violet-200">Finance System</span>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2" aria-label="Main">
          {NAV.filter((item) => item.to !== '/settings' || can('settings:self')).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium touch-ready transition-all duration-200
                ${isActive ? 'bg-violet-500/10 text-violet-400 border border-violet-500/20 shadow-sm' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary dark:hover:bg-surface-elevated dark:hover:text-text-primary'}`
              }
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-border-base p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-text-primary">{user?.name}</p>
              <p className="text-[11px] capitalize text-text-muted">{user?.role}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-1.5 text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
            >
              <LogOut className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-surface/60 backdrop-blur-sm" onClick={() => setDrawer(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-64 bg-surface-raised p-3 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <span className="flex size-6 items-center justify-center rounded-lg bg-violet-600 text-[10px] font-bold text-white shadow-violet">
                  ₹
                </span>
                <span className="text-sm font-semibold tracking-tight text-text-primary">Finance System</span>
              </span>
              <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded-lg p-1">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <nav className="space-y-0.5" aria-label="Mobile main">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setDrawer(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-3 py-3 text-sm font-medium touch-ready transition-all duration-200
                    ${isActive ? 'bg-violet-500/10 text-violet-400 border border-violet-500/20' : 'text-text-secondary hover:bg-surface-hover dark:hover:bg-surface-elevated'}`
                  }
                >
                  <item.icon className="size-4" aria-hidden />
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="mt-4 flex w-full items-center gap-2 rounded-lg px-3 py-3 text-sm font-medium touch-ready text-text-secondary hover:bg-surface-hover transition-all duration-200"
            >
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border-base bg-surface-raised/80 px-3 backdrop-blur-sm sm:px-4">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Open menu"
            className="rounded-lg p-2 touch-ready text-text-secondary hover:bg-surface-hover hover:text-text-primary transition-all duration-200 lg:hidden"
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1" />

          <ThemeSwitcher />

          {/* Connectivity + sync */}
          <div className="flex items-center gap-1.5">
            {status.connectivity === 'offline' ? (
              <Badge tone="danger" title="No internet connection. New records are saved on this device only.">
                <WifiOff className="size-3" aria-hidden /> Offline
              </Badge>
            ) : (
              <Badge tone="success" title="Connected">
                <Wifi className="size-3" aria-hidden /> Online
              </Badge>
            )}
            {showPending && (
              <button
                type="button"
                onClick={() => navigate('/settings/sync')}
                title="Open sync status"
                className="rounded-lg p-2 touch-ready transition-all duration-200"
              >
                <Badge tone={status.conflicts > 0 ? 'warning' : 'pending'}>
                  <CloudUpload className="size-3" aria-hidden />
                  {(pendingOpsCount ?? 0) > 0 ? `${pendingOpsCount} pending` : 'Conflicts'}
                </Badge>
              </button>
            )}
            <button
              type="button"
              onClick={() => void flush()}
              disabled={status.syncing || status.connectivity === 'offline'}
              aria-label="Sync now"
              title="Sync now"
              className="rounded-lg p-2 touch-ready text-text-muted hover:bg-surface-hover hover:text-text-primary disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
            >
              <RefreshCw className={`size-4 ${status.syncing ? 'animate-spin' : ''}`} aria-hidden />
            </button>
          </div>
        </header>

        {isMockMode() && (
          <div className="no-print flex items-center gap-2 border-b border-violet-500/20 bg-violet-500/10 px-3 py-1.5 text-[11px] font-medium text-violet-300 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300 sm:px-4">
            <ShieldAlert className="size-3.5 shrink-0" aria-hidden />
            MOCK MODE — using in-browser demo fixtures, not a real backend. Do not enter real financial data.
          </div>
        )}

        <main
          key={location.pathname}
          className="mx-auto w-full max-w-6xl flex-1 px-3 pb-24 pt-4 animate-fade-in sm:px-4 sm:pt-6 lg:pb-8"
        >
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav
          className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-border-base bg-surface-raised pb-[env(safe-area-inset-bottom)] lg:hidden"
          aria-label="Bottom navigation"
        >
          {MOBILE_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium
                ${isActive ? 'text-violet-400 dark:text-violet-400' : 'text-text-muted'}`
              }
            >
              <item.icon className="size-5" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}

export function RequireAuth({ children }: { children?: React.ReactNode }) {
  const { session, loading, authError, clearAuthError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  if (loading) {
    return (
      <div className="flex min-h-full items-center justify-center bg-surface-sunken">
        <span className="inline-block size-6 animate-spin rounded-full border-2 border-border-strong border-t-violet-500" aria-hidden />
        <span className="sr-only">Checking session…</span>
      </div>
    )
  }
  if (!session) {
    if (authError) {
      return (
        <div className="flex min-h-full items-center justify-center bg-surface-sunken px-6">
          <Card className="w-full max-w-md p-0">
            <div className="bg-surface-raised p-6">
              <div className="flex items-center gap-3 mb-3">
                <AlertCircle className="size-6 text-error" aria-hidden />
                <h2 className="text-sm font-semibold text-text-primary">Session expired</h2>
              </div>
              <p className="text-sm text-text-secondary mb-5">{authError}</p>
              <Button variant="primary" size="lg" className="w-full" onClick={() => {
                clearAuthError()
                navigate('/login', { state: { from: location.pathname + location.search }, replace: true })
              }}>
                Sign in again
              </Button>
            </div>
          </Card>
        </div>
      )
    }
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
  }
  return <>{children}</>
}
