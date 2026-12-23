import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, XCircle } from 'lucide-react'
import { getApi } from '@/api/provider'
import { errorMessage } from '@/api/errors'
import type { BackupStatus } from '@/domain/types'
import { useAuth } from '@/features/auth/AuthProvider'
import { formatDateTime, formatRelative } from '@/lib/dates'
import { formatFileSize, plural } from '@/lib/format'
import { Button } from '@/ui/Button'
import { Card, CardBody, CardHeader, Facts, Notice, PageHeader } from '@/ui/Card'
import { ConfirmDialog } from '@/ui/Modal'
import { Loaded, PermissionDenied } from '@/ui/States'
import { useToast } from '@/ui/Toast'

const OLD_KEY = 'fms.mockdb.v1' // where the first version of the app kept its records in the browser

function BackupCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<'backup' | 'test' | null>(null)
  const query = useQuery({ queryKey: ['backup'], queryFn: () => getApi().getBackupStatus() })
  async function run(kind: 'backup' | 'test', call: () => Promise<BackupStatus>, done: string) {
    setBusy(kind)
    try {
      const s = await call()
      qc.setQueryData(['backup'], s)
      if (s.unresolvedErrors.length) toast.error('It did not work', s.unresolvedErrors.join(' '))
      else toast.success(done)
    } catch (err) {
      toast.error('It did not work', err)
    }
    setBusy(null)
  }
  return (
    <Card><CardHeader title="Backup" subtitle="Encrypted copies of all records and photos" /><CardBody className="space-y-4 pt-0 sm:pt-0">
      <Loaded query={query}>{(s) => !s.configured ? <Notice tone="danger" title="Backups are not set up">Set <code className="font-mono">FMS_BACKUP_DIRS</code> and <code className="font-mono">FMS_BACKUP_PASSPHRASE</code> on the server. OPERATIONS.md explains how.</Notice> : (
        <div className="space-y-4">
          {s.unresolvedErrors.map((e) => <Notice key={e} tone="danger">{e}</Notice>)}
          <Facts items={[['Last backup', s.lastBackupAt ? `${formatDateTime(s.lastBackupAt)} (${formatRelative(s.lastBackupAt)})` : 'Never'], ['Last restore test', s.lastRestoreTestAt ? formatDateTime(s.lastRestoreTestAt) : 'Never'], ['Folder', s.destination]]} />
          <div className="flex flex-wrap gap-2"><Button size="sm" loading={busy === 'backup'} disabled={!!busy} onClick={() => void run('backup', () => getApi().requestBackup(), 'Backup created and checked')}>Back up now</Button><Button size="sm" variant="secondary" loading={busy === 'test'} disabled={!!busy || s.files.length === 0} onClick={() => void run('test', () => getApi().runRestoreTest(), 'The newest backup can be restored')}>Test the newest backup</Button></div>
          {s.files.length > 0 && <ul className="space-y-1 text-xs text-text-muted">{s.files.slice(0, 6).map((f) => <li key={f.name} className="flex justify-between gap-3"><span className="min-w-0 break-all">{f.name}</span><span className="shrink-0">{formatFileSize(f.sizeBytes)}</span></li>)}</ul>}
        </div>
      )}</Loaded>
    </CardBody></Card>
  )
}

function IntegrityCard() {
  const query = useQuery({ queryKey: ['integrity'], queryFn: () => getApi().checkIntegrity(), enabled: false, gcTime: 0 })
  return (
    <Card><CardHeader title="Data check" subtitle="Recalculates balances and looks for damaged or changed records" actions={<Button size="sm" variant="secondary" loading={query.isFetching} onClick={() => void query.refetch()}>Run check</Button>} />
      <CardBody className="pt-0 sm:pt-0">
        {query.error && <Notice tone="danger">{errorMessage(query.error)}</Notice>}
        {query.data && <><Notice tone={query.data.ok ? 'success' : 'danger'} title={query.data.ok ? 'All checks passed' : 'Problems found. Stop entering records and see OPERATIONS.md.'} /><ul className="mt-3 space-y-2 text-sm">{query.data.checks.map((c) => <li key={c.name} className="flex gap-2">{c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-error" aria-label="Failed" />}<span><span className="font-medium">{c.name}</span> <span className="text-text-muted">{c.detail}</span></span></li>)}</ul></>}
      </CardBody>
    </Card>
  )
}

function ImportCard() {
  const toast = useToast()
  const qc = useQueryClient()
  const [data, setData] = useState<{ source: string; value: Record<string, unknown> } | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const local = localStorage.getItem(OLD_KEY)
  function read(source: string, text: string) {
    try {
      const value = JSON.parse(text) as Record<string, unknown>
      if (!Array.isArray(value.customers)) throw new Error('no customers')
      setFailure(null)
      setData({ source, value })
    } catch {
      setFailure('This is not a file from the first version of the app.')
    }
  }
  async function run() {
    setBusy(true)
    try {
      const n = await getApi().importLegacy(data!.value)
      toast.success('Import finished', `${plural(n.customers, 'customer')}, ${plural(n.accounts, 'account')}, ${plural(n.transactions, 'entry', 'entries')}, ${plural(n.expenses, 'expense')}`)
      void qc.invalidateQueries()
    } catch (err) {
      setFailure(errorMessage(err))
    }
    setBusy(false)
    setData(null)
  }
  const size = (key: string) => (Array.isArray(data?.value[key]) ? (data.value[key] as unknown[]).length : 0)
  return (
    <Card><CardHeader title="Records from the first version" subtitle="That version kept its records inside the browser" /><CardBody className="space-y-3 pt-0 sm:pt-0 text-sm text-text-secondary">
      <p>Only an empty system can take them over. Either everything is imported, or nothing.</p>
      <div className="flex flex-wrap items-center gap-2">
        {local && <><Button size="sm" onClick={() => read('this browser', local)}>Import from this browser</Button><Button size="sm" variant="secondary" onClick={() => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([local], { type: 'application/json' }))
          a.download = 'old-finance-records.json'
          a.click()
          window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
        }}>Save as a file</Button></>}
        <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-border-base px-3 text-xs font-medium text-text-primary focus-within:ring-2 focus-within:ring-accent hover:border-border-strong">Choose a file<input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void f.text().then((t) => read(f.name, t)) }} /></label>
      </div>
      {!local && <p className="text-xs text-text-muted">No old records in this browser at this address.</p>}
      {failure && <Notice tone="danger" title="Nothing was imported">{failure}</Notice>}
      <ConfirmDialog open={!!data} onClose={() => setData(null)} onConfirm={() => void run()} loading={busy} title="Import these records?" confirmLabel="Import"><p>From {data?.source}: {plural(size('customers'), 'customer')}, {plural(size('accounts'), 'account')}, {plural(size('transactions'), 'entry', 'entries')} and {plural(size('expenses'), 'expense')}. Every record goes through the current checks. The old copy stays where it is.</p></ConfirmDialog>
    </CardBody></Card>
  )
}

export default function DataPage() {
  const { can } = useAuth()
  if (!can('backup:view')) return <PermissionDenied />
  return <div><PageHeader title="Backup and data check" back={{ to: '/settings', label: 'Settings' }} /><div className="grid items-start gap-6 lg:grid-cols-2"><BackupCard /><div className="space-y-6"><IntegrityCard /><ImportCard /></div></div></div>
}
