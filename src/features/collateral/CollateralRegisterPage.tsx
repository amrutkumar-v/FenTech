import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { CollateralRegisterEntry } from '@/domain/types'
import { useAuth } from '@/features/auth/AuthProvider'
import { ReportPage } from '@/features/reports/ReportPage'
import { formatDate } from '@/lib/dates'
import { FINANCE_TYPE_LABELS, plural } from '@/lib/format'
import { StatusBadge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Card, CardBody } from '@/ui/Card'
import { Field, Segmented, Textarea } from '@/ui/Input'
import { ConfirmDialog, Modal } from '@/ui/Modal'
import { Pagination } from '@/ui/Pagination'
import { PhotoGallery, PhotoInput } from '@/ui/Photo'
import { EmptyState, Loaded } from '@/ui/States'
import { toSheet, type Column } from '@/ui/Table'
import { useToast } from '@/ui/Toast'

const COLUMNS: Column<CollateralRegisterEntry>[] = [
  { header: 'Customer', value: (e) => e.customerName }, { header: 'Account', value: (e) => FINANCE_TYPE_LABELS[e.financeType] },
  { header: 'Item', typed: true, value: (e) => e.collateral.description }, { header: 'Reference', value: (e) => e.collateral.reference }, { header: 'Photos', type: 'number', value: (e) => e.collateral.photos.length },
  { header: 'Recorded', type: 'date', value: (e) => e.collateral.recordedAt }, { header: 'Status', value: (e) => (e.collateral.status === 'held' ? 'Held' : 'Released') },
  { header: 'Released', type: 'date', value: (e) => e.collateral.releasedAt }, { header: 'Release note', typed: true, value: (e) => e.collateral.releaseNote },
]

function PhotosDialog({ entry, onClose }: { entry: CollateralRegisterEntry; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      await getApi().addCollateralPhotos(entry.collateral.id, files)
      void qc.invalidateQueries()
      toast.success('Photos added')
      onClose()
    } catch (err) {
      toast.error('Photos not added', err)
      setBusy(false)
    }
  }
  return <Modal open onClose={onClose} title="Add photos" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void save()} disabled={files.length === 0} loading={busy}>Add</Button></>}><PhotoInput label={entry.collateral.description} multiple files={files} onChange={setFiles} /></Modal>
}

function ReleaseDialog({ entry, onClose }: { entry: CollateralRegisterEntry; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    try {
      await getApi().releaseCollateral(entry.collateral.id, note.trim())
      void qc.invalidateQueries()
      toast.success('Release recorded')
      onClose()
    } catch (err) {
      toast.error('Release not recorded', err)
      setBusy(false)
    }
  }
  return (
    <ConfirmDialog open onClose={onClose} onConfirm={() => void run()} loading={busy} disabled={!note.trim()} title="Item returned?" confirmLabel="Record release">
      <p><strong translate="no">{entry.collateral.description}</strong> of {entry.customerName}. A release cannot be taken back.</p>
      <Field label="Who received it" htmlFor="release-note" required><Textarea id="release-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </ConfirmDialog>
  )
}

export default function CollateralRegisterPage() {
  const { can } = useAuth()
  const [status, setStatus] = useState<'held' | 'released' | 'all'>('held')
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState<{ kind: 'photos' | 'release'; entry: CollateralRegisterEntry } | null>(null)
  const query = useQuery({ queryKey: ['collateral', status, page], queryFn: () => getApi().listCollateral({ status: status === 'all' ? undefined : status, page, pageSize: 50 }) })
  return (
    <ReportPage title="Collateral" about={query.data && plural(query.data.total, 'item')} back={{ to: '/dashboard', label: 'Dashboard' }} sheets={query.data && [toSheet('Collateral', COLUMNS, query.data.items)]}
      filters={<Segmented className="no-print mb-4" label="Status" value={status} onChange={(s) => { setStatus(s); setPage(1) }} options={[{ id: 'held', label: 'Held' }, { id: 'released', label: 'Released' }, { id: 'all', label: 'All' }]} />}>
      <Loaded query={query}>
        {(data) => data.items.length === 0 ? <Card><EmptyState title="No items" description="Collateral is recorded when its account is opened." /></Card> : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.items.map((e) => (
                <Card key={e.collateral.id} className="avoid-break"><CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p translate="no" className="text-sm font-semibold">{e.collateral.description}</p><p className="text-xs text-text-muted"><Link className="underline" to={`/accounts/${e.collateral.accountId}`}>{e.customerName}</Link> · {FINANCE_TYPE_LABELS[e.financeType]}{e.collateral.reference && ` · ${e.collateral.reference}`}</p></div>
                    <StatusBadge status={e.collateral.status} />
                  </div>
                  <PhotoGallery photos={e.collateral.photos} />
                  <p className="text-xs text-text-muted">Recorded {formatDate(e.collateral.recordedAt)}{e.collateral.releasedAt && `. Released ${formatDate(e.collateral.releasedAt)}`}{e.collateral.releasedAt && <span translate="no">: {e.collateral.releaseNote}</span>}</p>
                  {e.collateral.status === 'held' && (
                    <div className="no-print flex gap-2">
                      {can('collateral:write') && <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'photos', entry: e })}>Add photos</Button>}
                      {can('collateral:release') && <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'release', entry: e })}>Record release</Button>}
                    </div>
                  )}
                </CardBody></Card>
              ))}
            </div>
            <Pagination page={page} pageSize={50} total={data.total} onPage={setPage} />
          </>
        )}
      </Loaded>
      {dialog?.kind === 'photos' && <PhotosDialog entry={dialog.entry} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'release' && <ReleaseDialog entry={dialog.entry} onClose={() => setDialog(null)} />}
    </ReportPage>
  )
}
