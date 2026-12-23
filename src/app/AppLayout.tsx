import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  BookOpen, CalendarClock, CloudUpload, FileBarChart, Gem, LayoutDashboard, Lightbulb, LogOut, Menu, Moon, Plus, Search, Settings, Sun, Users, Wallet, WifiOff, X,
} from 'lucide-react'
import { getApi } from '@/api/provider'
import { useStaleSince } from '@/api/connection'
import { useAuth } from '@/features/auth/AuthProvider'
import { SessionExpiredDialog } from '@/features/auth/LoginPage'
import { applyTheme } from '@/features/settings/theme'
import { useSync } from '@/offline/sync'
import { formatDateTime } from '@/lib/dates'
import { ButtonLink, IconButton } from '@/ui/Button'
import { Input } from '@/ui/Input'
import { LoadingState } from '@/ui/States'
import { useToast } from '@/ui/Toast'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/collections', label: 'Collections', icon: CalendarClock },
  { to: '/cashbook', label: 'Cashbook', icon: Wallet },
  { to: '/transactions', label: 'Transactions', icon: BookOpen },
  { to: '/collateral', label: 'Collateral', icon: Gem },
  { to: '/reports', label: 'Reports', icon: FileBarChart },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 text-sm font-semibold tracking-tight">
      <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-white" aria-hidden>₹</span> Finance System
    </Link>
  )
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex-1 space-y-0.5 overflow-y-auto p-3">
      {NAV.map((item) => (
        <NavLink
          key={item.to} to={item.to} end={item.to === '/'} onClick={onNavigate}
          className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${isActive ? 'bg-accent-soft text-accent' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`}
        >
          <item.icon className="size-4" aria-hidden /> {item.label}
        </NavLink>
      ))}
    </nav>
  )
}

function UserBox() {
  const { user, logout } = useAuth()
  const { status } = useSync()
  const toast = useToast()
  const waiting = status.pending + status.failed + status.conflicts
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border-base p-3">
      <div className="min-w-0 px-1">
        <p className="truncate text-sm font-medium">{user?.name}</p>
        <p className="text-xs text-text-muted">{user?.role === 'admin' ? 'Administrator' : 'Operator'}</p>
      </div>
      <IconButton label="Sign out" onClick={() => {
        if (waiting > 0 && !window.confirm('Some entries on this device are not on the server yet. They stay here and are sent the next time you sign in on this device. Sign out?')) return
        logout().catch((err: unknown) => toast.error('Still signed in', err))
      }}>
        <LogOut className="size-4" aria-hidden />
      </IconButton>
    </div>
  )
}

function SearchBox() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  return (
    <form role="search" className="relative min-w-0 max-w-md flex-1" onSubmit={(e: FormEvent) => {
      e.preventDefault()
      if (q.trim()) navigate(`/insights?q=${encodeURIComponent(q.trim())}`)
    }}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
      <Input type="search" aria-label="Search records" placeholder="Search, e.g. overdue gold" value={q} onChange={(e) => setQ(e.target.value)} className="py-2 pl-9" />
    </form>
  )
}

export function AppLayout() {
  const { status } = useSync()
  const stale = useStaleSince()
  const location = useLocation()
  const [drawer, setDrawer] = useState(false)
  const main = useRef<HTMLElement>(null)
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => getApi().getMeta(), staleTime: 60_000, refetchOnWindowFocus: true })
  const waiting = status.pending + status.failed + status.conflicts

  useEffect(() => { window.scrollTo(0, 0) }, [location.pathname])
  useEffect(() => {
    if (!drawer) return
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [drawer])

  return (
    <div className="min-h-full">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-white">Skip to content</a>

      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border-base bg-surface-raised lg:flex">
        <div className="flex h-14 items-center px-5"><Logo /></div>
        <Nav />
        <UserBox />
      </aside>

      {drawer && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-surface-raised shadow-pop">
            <div className="flex h-14 items-center justify-between pl-5 pr-2"><Logo /><IconButton autoFocus label="Close menu" onClick={() => setDrawer(false)}><X className="size-5" aria-hidden /></IconButton></div>
            <Nav onNavigate={() => setDrawer(false)} />
            <UserBox />
          </div>
        </div>
      )}

      <div className="lg:pl-60 print:pl-0">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-1.5 border-b border-border-base bg-surface px-3 sm:gap-2 sm:px-6">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setDrawer(true)}><Menu className="size-5" aria-hidden /></IconButton>
          <SearchBox />
          <div className="ml-auto flex items-center gap-1.5">
            {waiting > 0 && (
              <Link to="/settings/sync" className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${status.failed + status.conflicts > 0 ? 'bg-error-soft text-error' : 'bg-warning-soft text-warning'}`}>
                <CloudUpload className="size-4" aria-hidden /> {waiting}<span className="hidden sm:inline">{status.failed + status.conflicts > 0 ? 'need attention' : 'not uploaded'}</span>
              </Link>
            )}
            <IconButton label="Switch between light and dark" onClick={() => applyTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}>
              <Sun className="hidden size-4 dark:block" aria-hidden /><Moon className="size-4 dark:hidden" aria-hidden />
            </IconButton>
            <ButtonLink to="/payments/receipt" size="sm" icon={<Plus className="size-4" aria-hidden />}>Payment</ButtonLink>
          </div>
        </header>

        {meta.data?.demo && <p className="no-print bg-ice-soft px-4 py-1.5 text-center text-xs font-medium text-ice">Demonstration with invented records. Do not enter real customers here.</p>}
        {meta.data?.locked && <p role="status" className="no-print bg-warning-soft px-4 py-1.5 text-center text-xs font-medium text-warning">Real entries are locked. The business owner must first approve the calculation rules, and the legal requirements must be checked.</p>}
        {!status.online && (
          <p role="status" className="no-print flex items-center justify-center gap-2 bg-warning-soft px-4 py-1.5 text-center text-xs font-medium text-warning">
            <WifiOff className="size-3.5 shrink-0" aria-hidden />
            <span>No connection to the server. Payments and other entries are kept on this device and sent later.{stale && ` Lists and balances are from ${formatDateTime(stale)}.`}</span>
          </p>
        )}

        <main ref={main} id="main" tabIndex={-1} className="print-flat mx-auto w-full max-w-6xl animate-fade-in px-4 pb-24 pt-5 outline-none sm:px-6 sm:pt-6 lg:pb-12" key={location.pathname}>
          <Outlet />
        </main>
      </div>

      <nav aria-label="Shortcuts" className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-border-base bg-surface-raised pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.slice(0, 5).map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${isActive ? 'text-accent' : 'text-text-muted'}`}>
            <item.icon className="size-5" aria-hidden /> {item.label}
          </NavLink>
        ))}
      </nav>
      <SessionExpiredDialog />
    </div>
  )
}

export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingState label="Checking your session…" />
  if (!session) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
  return <AppLayout />
}
