import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { LanguageSwitch } from '@/i18n/LanguageSwitch'
import { Eye, EyeOff } from 'lucide-react'
import { getApi } from '@/api/provider'
import { errorMessage } from '@/api/errors'
import { Button, IconButton } from '@/ui/Button'
import { Card, CardBody, Notice } from '@/ui/Card'
import { Field, Input } from '@/ui/Input'
import { Modal } from '@/ui/Modal'
import { useAuth } from './AuthProvider'

export function PasswordInput({ id, value, onChange, autoComplete, ...rest }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <Input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} className="pr-12" {...rest} />
      <IconButton label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)} className="absolute right-1 top-1/2 size-9 -translate-y-1/2">
        {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </IconButton>
    </div>
  )
}

function SignInForm({ fixedEmail, demo = [] }: { fixedEmail?: string; demo?: { name: string; email: string; password: string }[] }) {
  const { login } = useAuth()
  const [email, setEmail] = useState(fixedEmail ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function signIn(who: string, secret: string) {
    setBusy(true)
    setError(null)
    try {
      await login(who, secret)
    } catch (err) {
      setError(errorMessage(err))
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) return setError('Enter your email and password.')
    void signIn(email.trim(), password)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {error && <Notice tone="danger">{error}</Notice>}
      <Field label="Email" htmlFor="email"><Input id="email" type="email" autoComplete="username" value={email} readOnly={!!fixedEmail} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Password" htmlFor="password"><PasswordInput id="password" autoComplete="current-password" value={password} onChange={setPassword} /></Field>
      <Button type="submit" className="w-full" size="lg" loading={busy}>Sign in</Button>
      {demo.length > 0 && (
        <div className="space-y-2 border-t border-border-base pt-4">
          <p className="text-[0.8125rem] text-text-muted">Or open the demonstration as</p>
          {demo.map((d) => <Button key={d.email} variant="secondary" className="w-full" disabled={busy} onClick={() => void signIn(d.email, d.password)}>{d.name}</Button>)}
        </div>
      )}
    </form>
  )
}

export function LoginPage() {
  const { session, loading } = useAuth()
  const location = useLocation()
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => getApi().getMeta() })
  if (session && !loading) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8"><LanguageSwitch large /></div>
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand text-2xl font-semibold text-white" aria-hidden>₹</div>
          <h1 className="text-2xl font-semibold tracking-tight">Finance Management System</h1>
          <p className="mt-1 text-sm text-text-muted">For authorised users only</p>
        </div>
        {meta.data?.demo && <Notice className="mb-4" title="Demonstration">All customers and amounts are invented. Do not enter real names, phone numbers or photos.{meta.data.notice && ` ${meta.data.notice}`}</Notice>}
        {meta.data?.setupRequired && <Notice tone="warning" className="mb-4" title="Not set up yet">Run <code className="font-mono">npm run setup</code> on the server to create your sign-in.</Notice>}
        {meta.error && <Notice tone="danger" className="mb-4">The server cannot be reached. Check that it is running.</Notice>}
        <Card className="rounded-2xl"><CardBody className="sm:p-6"><SignInForm demo={meta.data?.demoLogins} /></CardBody></Card>
      </div>
    </main>
  )
}

/** Signing in again without leaving the page, so a half-filled form is kept. */
export function SessionExpiredDialog() {
  const { expired, user, logout } = useAuth()
  return (
    <Modal open={expired && !!user} title="Sign in again">
      <p className="mb-4 text-sm text-text-secondary">Your session has ended. What you typed on this page is still here.</p>
      <SignInForm fixedEmail={user?.email} />
      <button type="button" className="mt-4 text-sm text-text-muted underline" onClick={() => void logout()}>Sign in as someone else</button>
    </Modal>
  )
}
