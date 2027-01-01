import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  BookOpen, CloudUpload, FileBarChart, Gem, HandCoins, LayoutDashboard, Lightbulb, LogOut, Menu, Moon, Plus, Search, Settings, Sun, Users, Wallet, WifiOff, X,
} from 'lucide-react'
import { getApi } from '@/api/provider'
import { useStaleSince } from '@/api/connection'
import { useAuth } from '@/features/auth/AuthProvider'
import { SessionExpiredDialog } from '@/features/auth/LoginPage'
import { applyTheme } from '@/features/settings/theme'
import { say } from '@/i18n/language'
import { LanguageSwitch } from '@/i18n/LanguageSwitch'
import { useSync } from '@/offline/sync'
import { formatDateTime } from '@/lib/dates'
import { IconButton } from '@/ui/Button'
import { Input } from '@/ui/Input'
import { LoadingState } from '@/ui/States'
import { useToast } from '@/ui/Toast'

/** Two sides: the daily round, and everything to look at afterwards. The menu shows one at a time. */
const SIDES = [
  { to: '/', label: 'Collection', icon: HandCoins, items: [
    { to: '/', label: 'Collect money', icon: HandCoins },
    { to: '/customers', label: 'Customers', icon: Users },
  ] },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, items: [
    { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    { to: '/cashbook', label: 'Cashbook', icon: Wallet },
    { to: '/transactions', label: 'Transactions', icon: BookOpen },
    { to: '/collateral', label: 'Collateral', icon: Gem },
    { to: '/reports', label: 'Reports', icon: FileBarChart },
    { to: '/insights', label: 'Insights', icon: Lightbulb },
    { to: '/settings', label: 'Settings', icon: Settings },
  ] },
]

/** On a tablet the sidebar is a narrow strip: icons with the names kept for screen readers and as tooltips. */
const wide = (narrow: boolean) => (narrow ? 'md:max-lg:sr-only' : '')

function Logo({ narrow = false }: { narrow?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5 text-[0.9375rem] font-semibold tracking-tight">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[0.625rem] bg-brand text-base text-white" aria-hidden>₹</span>
      <span className={wide(narrow)}>Finance System</span>
    </Link>
  )
}

function Nav({ onNavigate, narrow = false }: { onNavigate?: () => void; narrow?: boolean }) {
  const { pathname } = useLocation()
  const side = SIDES[1]!.items.some((i) => pathname.startsWith(i.to)) ? SIDES[1]! : SIDES[0]!
  return (
    <nav aria-label="Main" className={`flex-1 space-y-5 overflow-y-auto px-3 py-4 ${narrow ? 'md:max-lg:space-y-3' : ''}`}>
      <div className={`grid grid-cols-2 gap-1 rounded-xl bg-surface-sunken p-1 ${narrow ? 'md:max-lg:grid-cols-1' : ''}`}>
        {SIDES.map((s) => (
          <Link key={s.to} to={s.to} onClick={onNavigate} aria-current={s === side || undefined} title={narrow ? s.label : undefined}
            className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-[0.8125rem] font-semibold leading-tight transition-colors ${narrow ? 'md:max-lg:min-h-11' : ''} ${s === side ? 'bg-brand text-white' : 'text-text-secondary hover:bg-surface-hover'}`}>
            <s.icon className="size-5 shrink-0" aria-hidden /><span className={wide(narrow)}>{s.label}</span>
          </Link>
        ))}
      </div>
          <ul className="space-y-0.5">
            {side.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to} end={item.to === '/'} onClick={onNavigate} title={narrow ? item.label : undefined}
                  className={({ isActive }) => `flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${narrow ? 'md:max-lg:justify-center md:max-lg:px-0' : ''} ${isActive ? 'bg-accent-soft text-accent' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`}
                >
                  <item.icon className="size-[1.125rem] shrink-0" aria-hidden /> <span className={wide(narrow)}>{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
    </nav>
  )
}

function UserBox({ narrow = false }: { narrow?: boolean }) {
  const { user, logout } = useAuth()
  const { status } = useSync()
  const toast = useToast()
  const waiting = status.pending + status.failed + status.conflicts
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border-base p-3 md:max-lg:justify-center">
      <div className={`min-w-0 px-1 ${wide(narrow)}`}>
        <p className="truncate text-sm font-medium">{user?.name}</p>
        <p className="text-xs text-text-muted">{user?.role === 'admin' ? 'Administrator' : 'Operator'}</p>
      </div>
      <IconButton label="Sign out" onClick={() => {
        if (waiting > 0 && !window.confirm(say('Some entries on this device are not on the server yet. They stay here and are sent the next time you sign in on this device. Sign out?'))) return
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
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const jump = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k' || document.querySelector('dialog[open]')) return
      e.preventDefault()
      input.current?.focus()
      input.current?.select()
    }
    window.addEventListener('keydown', jump)
    return () => window.removeEventListener('keydown', jump)
  }, [])
  return (
    <form role="search" className="relative min-w-0 max-w-md flex-1" onSubmit={(e: FormEvent) => {
      e.preventDefault()
      if (q.trim()) navigate(`/insights?q=${encodeURIComponent(q.trim())}`)
    }}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
      <Input ref={input} type="search" aria-label="Search records" aria-keyshortcuts="Control+K" placeholder="Search records" value={q} onChange={(e) => setQ(e.target.value)} className="border-transparent! bg-surface-hover! py-2 pl-9 focus:border-accent! lg:pr-16" />
      <kbd aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border-base bg-surface-raised px-1.5 font-sans text-[11px] text-text-muted lg:block">Ctrl K</kbd>
    </form>
  )
}

/** The menu on a phone. A real dialog, so the focus stays inside and returns to the button. */
function Drawer({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref} aria-label="Menu" onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      className="dark no-print m-0 h-dvh max-h-none w-72 max-w-[85%] animate-drawer-in flex-col bg-surface-raised p-0 text-text-primary shadow-pop open:flex md:hidden"
    >
      <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2"><Logo /><IconButton label="Close menu" onClick={onClose}><X className="size-5" aria-hidden /></IconButton></div>
      <Nav onNavigate={onClose} />
      <UserBox />
    </dialog>
  )
}

const TABS = [
  { to: '/', label: 'Collection', icon: HandCoins },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/customers/new', label: 'New account', icon: Plus, main: true },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
]
const tab = 'flex min-h-15 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors focus-visible:-outline-offset-2'

export function AppLayout() {
  const { status } = useSync()
  const stale = useStaleSince()
  const location = useLocation()
  const [drawer, setDrawer] = useState(false)
  const main = useRef<HTMLElement>(null)
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => getApi().getMeta(), staleTime: 60_000, refetchOnWindowFocus: true })
  const waiting = status.pending + status.failed + status.conflicts

  // A new page starts at its top, for the eyes and for the keyboard.
  const shown = useRef(location.pathname)
  useEffect(() => {
    if (shown.current === location.pathname) return
    shown.current = location.pathname
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [location.pathname])

  return (
    <div className="min-h-full">
      <a href="#main" onClick={(e) => { e.preventDefault(); main.current?.focus() }} className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-white">Skip to content</a>

      <aside className="dark no-print fixed inset-y-0 left-0 z-30 hidden w-[4.5rem] flex-col border-r border-border-base bg-surface-raised text-text-primary md:flex lg:w-60">
        <div className="flex h-16 shrink-0 items-center px-5 md:max-lg:justify-center md:max-lg:px-0"><Logo narrow /></div>
        <Nav narrow />
        <UserBox narrow />
      </aside>

      {drawer && <Drawer onClose={() => setDrawer(false)} />}

      <div className="md:pl-[4.5rem] lg:pl-60 print:pl-0">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border-base bg-surface-raised px-4 sm:px-6 md:h-16">
          <SearchBox />
          <div className="ml-auto flex items-center gap-1.5">
            {waiting > 0 && (
              <Link to="/settings/sync" className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${status.failed + status.conflicts > 0 ? 'bg-error-soft text-error' : 'bg-warning-soft text-warning'}`}>
                <CloudUpload className="size-4" aria-hidden /> {waiting}<span className="hidden sm:inline">{status.failed + status.conflicts > 0 ? 'need attention' : 'not uploaded'}</span>
              </Link>
            )}
            <LanguageSwitch />
            <IconButton label="Switch between light and dark" onClick={() => applyTheme(document.documentElement.classList.contains('dark') ? 'light' : 'dark')}>
              <Sun className="hidden size-4 dark:block" aria-hidden /><Moon className="size-4 dark:hidden" aria-hidden />
            </IconButton>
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

        <main ref={main} id="main" tabIndex={-1} className="print-flat mx-auto w-full max-w-6xl animate-fade-in px-4 pb-28 pt-5 outline-none sm:px-6 md:pb-12 md:pt-7" key={location.pathname}>
          <Outlet />
        </main>
      </div>

      <nav aria-label="Shortcuts" className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-border-base bg-surface-raised pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/' || location.pathname === '/customers/new'} className={({ isActive }) => `${tab} ${isActive || item.main ? 'text-accent' : 'text-text-muted'}`}>
            {item.main ? <span className="flex h-7 w-11 items-center justify-center rounded-full bg-brand text-white"><item.icon className="size-5" aria-hidden /></span> : <span className="flex h-7 items-center"><item.icon className="size-5" aria-hidden /></span>} {item.label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setDrawer(true)} aria-haspopup="dialog" className={`${tab} text-text-muted`}><span className="flex h-7 items-center"><Menu className="size-5" aria-hidden /></span> More</button>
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
