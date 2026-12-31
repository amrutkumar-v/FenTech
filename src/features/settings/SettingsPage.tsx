import { useState, type FormEvent } from 'react'
import { LanguageSwitch } from '@/i18n/LanguageSwitch'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import { errorMessage } from '@/api/errors'
import type { BusinessProfile } from '@/domain/types'
import { useAuth } from '@/features/auth/AuthProvider'
import { PasswordInput } from '@/features/auth/LoginPage'
import { useBusiness } from '@/features/reports/ReportPage'
import { useSync } from '@/offline/sync'
import { formatDateTime } from '@/lib/dates'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice, PageHeader } from '@/ui/Card'
import { Field, Input, Segmented } from '@/ui/Input'
import { Loaded } from '@/ui/States'
import { useToast } from '@/ui/Toast'
import { applyTheme, getThemePref } from './theme'

function PasswordCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', repeat: '' })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function save(e: FormEvent) {
    e.preventDefault()
    if (form.newPassword !== form.repeat) return setError('The new passwords are not the same.')
    setBusy(true)
    setError(null)
    try {
      await getApi().changePassword({ currentPassword: form.currentPassword, newPassword: form.newPassword })
      toast.success('Password changed', 'Your other devices were signed out.')
      setForm({ currentPassword: '', newPassword: '', repeat: '' })
      void qc.invalidateQueries({ queryKey: ['sessions'] })
    } catch (err) {
      setError(errorMessage(err))
    }
    setBusy(false)
  }
  return (
    <Card><CardHeader title="Password" /><CardBody className="pt-0 sm:pt-0">
      <form onSubmit={(e) => void save(e)} className="space-y-4">
        <Field label="Current password" htmlFor="pw-now"><PasswordInput id="pw-now" autoComplete="current-password" value={form.currentPassword} onChange={(v) => setForm({ ...form, currentPassword: v })} /></Field>
        <Field label="New password" htmlFor="pw-new" hint="At least 10 characters. A few unrelated words work well."><PasswordInput id="pw-new" autoComplete="new-password" value={form.newPassword} onChange={(v) => setForm({ ...form, newPassword: v })} /></Field>
        <Field label="New password again" htmlFor="pw-again"><PasswordInput id="pw-again" autoComplete="new-password" value={form.repeat} onChange={(v) => setForm({ ...form, repeat: v })} /></Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" loading={busy} disabled={!form.currentPassword || !form.newPassword || !form.repeat}>Change password</Button>
      </form>
    </CardBody></Card>
  )
}

/** "Chrome on Windows" from the long text browsers send. */
function deviceName(agent: string): string {
  const browser = ([['Edg', 'Edge'], ['OPR', 'Opera'], ['SamsungBrowser', 'Samsung Internet'], ['Firefox', 'Firefox'], ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Safari', 'Safari']] as const).find(([k]) => agent.includes(k))?.[1]
  const system = ([['Android', 'Android'], ['iPhone', 'iPhone'], ['iPad', 'iPad'], ['Windows', 'Windows'], ['Mac OS', 'Mac'], ['Linux', 'Linux']] as const).find(([k]) => agent.includes(k))?.[1]
  return browser && system ? `${browser} on ${system}` : agent.slice(0, 60)
}

function DevicesCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const query = useQuery({ queryKey: ['sessions'], queryFn: () => getApi().listSessions() })
  const act = (what: Promise<void>, done: string) => void what.then(() => toast.success(done), (err: unknown) => toast.error('Not done', err)).finally(() => void qc.invalidateQueries({ queryKey: ['sessions'] }))
  return (
    <Card className="overflow-hidden"><CardHeader title="Signed-in devices" actions={(query.data?.length ?? 0) > 1 && <Button size="sm" variant="secondary" onClick={() => act(getApi().revokeOtherSessions(), 'Other devices signed out')}>Sign out my others</Button>} />
      <Loaded query={query}>{(all) => (
        <ul className="divide-y divide-border-base border-t border-border-base">{all.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5"><span className="min-w-0"><span className="flex flex-wrap items-center gap-2 font-medium"><span title={s.device}>{deviceName(s.device)}</span>{s.current && <Badge tone="success">This device</Badge>}</span><span className="text-xs text-text-muted">{s.userName} · last used {formatDateTime(s.lastSeenAt)}</span></span>{!s.current && <Button size="sm" variant="ghost" onClick={() => act(getApi().revokeSession(s.id), 'Device signed out')}>Sign out</Button>}</li>)}</ul>
      )}</Loaded>
    </Card>
  )
}

function BusinessForm({ initial }: { initial: BusinessProfile }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [form, setForm] = useState(initial)
  const [busy, setBusy] = useState(false)
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      qc.setQueryData(['business'], await getApi().saveBusinessProfile(form))
      toast.success('Saved', 'New receipts use these details. Earlier receipts keep the old ones.')
    } catch (err) {
      toast.error('Not saved', err)
    }
    setBusy(false)
  }
  return (
    <form onSubmit={(e) => void save(e)} className="space-y-4">
      <Field label="Business name" htmlFor="biz-name"><Input id="biz-name" maxLength={120} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} /></Field>
      <Field label="Address and phone" htmlFor="biz-contact"><Input id="biz-contact" maxLength={200} value={form.businessContact} onChange={(e) => setForm({ ...form, businessContact: e.target.value })} /></Field>
      <Button type="submit" loading={busy}>Save</Button>
    </form>
  )
}

export default function SettingsPage() {
  const { can, user } = useAuth()
  const { status } = useSync()
  const business = useBusiness()
  const meta = useQuery({ queryKey: ['meta'], queryFn: () => getApi().getMeta(), staleTime: 60_000 })
  const shared = meta.data?.shared
  const [theme, setTheme] = useState(getThemePref())
  return (
    <div>
      <PageHeader title="Settings" subtitle={user && `${user.name} · ${user.role === 'admin' ? 'Administrator' : 'Operator'}`} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card><CardHeader title="Appearance and language" subtitle="For this device" /><CardBody className="space-y-4 pt-0 sm:pt-0"><LanguageSwitch large /><Segmented label="Appearance" value={theme} onChange={(t) => { applyTheme(t); setTheme(t) }} options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'Same as device' }]} /></CardBody></Card>
          {can('settings:users') && !meta.isPending && !shared && <Card><CardHeader title="Printed on receipts and reports" /><CardBody className="pt-0 sm:pt-0"><Loaded query={business}>{(b) => <BusinessForm initial={b} />}</Loaded></CardBody></Card>}
          <Card className="overflow-hidden"><ul className="divide-y divide-border-base text-sm">
            <li><Link to="/settings/sync" className="block px-4 py-3 hover:bg-surface-hover sm:px-5"><span className="block font-medium">Entries on this device</span><span className="text-xs text-text-muted">{status.pending + status.failed + status.conflicts === 0 ? 'Everything is on the server' : `${status.pending} waiting, ${status.failed + status.conflicts} need attention`}</span></Link></li>
            {can('backup:view') && <li><Link to="/settings/data" className="block px-4 py-3 hover:bg-surface-hover sm:px-5"><span className="block font-medium">Backup and data check</span><span className="text-xs text-text-muted">Backups, restore test, integrity check, old data</span></Link></li>}
          </ul></Card>
        </div>
        <div className="space-y-6">{meta.isPending ? null : shared ? <Notice title="Public demonstration">Visitors share the sign-ins, so passwords, devices and the business name cannot be changed here.</Notice> : <><DevicesCard /><PasswordCard /></>}</div>
      </div>
    </div>
  )
}
