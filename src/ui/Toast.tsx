import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { errorMessage } from '@/api/errors'
import { IconButton } from './Button'

type Tone = 'success' | 'error' | 'warning'
interface Toast { id: number; tone: Tone; title: string; description?: string }

interface ToastContextValue {
  success: (title: string, description?: string) => void
  warning: (title: string, description?: string) => void
  /** Accepts a caught error or plain text. */
  error: (title: string, cause?: unknown) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)
const look = { success: [CheckCircle2, 'text-success'], error: [AlertTriangle, 'text-error'], warning: [Info, 'text-warning'] } as const

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const next = useRef(0)
  const remove = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), [])
  const push = useCallback((tone: Tone, title: string, description?: string) => {
    const id = ++next.current
    setToasts((all) => [...all.slice(-2), { id, tone, title, description }])
    window.setTimeout(() => remove(id), tone === 'success' ? 5000 : 12_000)
  }, [remove])
  const value = useMemo<ToastContextValue>(() => ({
    success: (t, d) => push('success', t, d),
    warning: (t, d) => push('warning', t, d),
    error: (t, c) => push('error', t, c === undefined ? undefined : typeof c === 'string' ? c : errorMessage(c)),
  }), [push])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 sm:bottom-auto sm:right-4 sm:top-16 sm:items-end" role="status" aria-live="polite">
        {toasts.map((t) => {
          const [Icon, color] = look[t.tone]
          return (
            <div key={t.id} className="pointer-events-auto flex w-full max-w-sm animate-scale-in items-start gap-3 rounded-xl border border-border-base bg-surface-elevated p-3 shadow-pop">
              <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold text-text-primary">{t.title}</p>
                {t.description && <p className="mt-0.5 text-text-secondary">{t.description}</p>}
              </div>
              <IconButton label="Dismiss" className="-m-1.5 size-9" onClick={() => remove(t.id)}><X className="size-3.5" aria-hidden /></IconButton>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
