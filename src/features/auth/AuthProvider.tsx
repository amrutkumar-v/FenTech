import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { QueryClient, useQueryClient } from '@tanstack/react-query'
import type { Session, User, UserRole } from '@/domain/types'
import { can, type Permission } from '@/domain/permissions'
import { getApi } from '@/api/provider'
import { setUnauthorizedHandler } from '@/api/http/adapter'
import { ApiError } from '@/api/errors'
import { cacheClear } from '@/offline/db'

/** Only the name and role are kept here, for starting without a connection. The session itself is an HttpOnly cookie. */
const SESSION_KEY = 'fms.session'

interface AuthContextValue {
  session: Session | null
  user: User | null
  role: UserRole | undefined
  loading: boolean
  /** The server ended the session while a page was open. The page stays, so typed details are not lost. */
  expired: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  can: (permission: Permission) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readStored(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null
    return s && s.user?.id && Date.parse(s.expiresAt) > Date.now() ? { user: s.user, expiresAt: s.expiresAt } : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [expired, setExpired] = useState(false)

  const store = useCallback((s: Session | null) => {
    setSession(s)
    setExpired(false)
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
    else localStorage.removeItem(SESSION_KEY)
  }, [])

  useEffect(() => {
    localStorage.removeItem('fms.token') // written by the first version of the app
    setUnauthorizedHandler(() => setExpired(true))
    let cancelled = false
    getApi().getSession()
      .then((s) => { if (!cancelled) store(s) })
      .catch(() => { if (!cancelled) setSession(readStored()) }) // no connection: continue with what is on the device
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => {
      cancelled = true
      setUnauthorizedHandler(() => {})
    }
  }, [store])

  const login = useCallback(async (email: string, password: string) => {
    const s = await getApi().login({ email, password })
    if (session && session.user.id !== s.user.id) {
      qc.clear()
      await cacheClear()
    }
    store(s)
  }, [qc, session, store])

  const logout = useCallback(async () => {
    try {
      await getApi().logout()
    } catch (err) {
      // Without the server the cookie cannot be removed, so say so instead of pretending.
      if (err instanceof ApiError && err.kind === 'network') throw new Error('Signing out needs a connection to the server.', { cause: err })
    }
    store(null)
    qc.clear()
    await cacheClear()
  }, [qc, store])

  const value = useMemo<AuthContextValue>(() => ({
    session, user: session?.user ?? null, role: session?.user.role, loading, expired, login, logout,
    can: (p) => can(session?.user.role, p),
  }), [session, loading, expired, login, logout])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        gcTime: 5 * 60_000,
        networkMode: 'always', // the client falls back to saved copies by itself
        retry: (count, error) => error instanceof ApiError && error.kind === 'server' && count < 2,
        refetchOnWindowFocus: true, // the other person may have entered something
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  })
}
