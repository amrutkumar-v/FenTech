import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { getApi } from '@/api/provider'
import { useAuth } from '@/features/auth/AuthProvider'
import { formatDateTime } from '@/lib/dates'
import { download, type Sheet } from '@/lib/export'
import { Button } from '@/ui/Button'
import { PageHeader } from '@/ui/Card'
import { useToast } from '@/ui/Toast'

export const useBusiness = () => useQuery({ queryKey: ['business'], queryFn: () => getApi().getBusinessProfile(), staleTime: 5 * 60_000 })

/** Title, exports and a printable page header around a report. `about` is one line: period or subject. */
export function ReportPage({ title, about, generatedAt, sheets, filters, back = { to: '/reports', label: 'Reports' }, children }: {
  title: string; about?: string; generatedAt?: string; sheets?: Sheet[]; filters?: ReactNode; back?: { to: string; label: string } | null; children: ReactNode
}) {
  const { user } = useAuth()
  const toast = useToast()
  const [opened] = useState(() => new Date().toISOString())
  const made = generatedAt ?? opened
  const business = useBusiness().data
  const save = (kind: 'csv' | 'xlsx') => {
    const notes = [business?.businessName, about, `Created ${formatDateTime(made)}`].filter((n): n is string => !!n)
    try {
      download(`${title} ${about ?? ''}`, kind, sheets!.map((s) => ({ ...s, notes: [...notes, ...(s.notes ?? [])] })))
    } catch (err) {
      toast.error('The file could not be created', err)
    }
  }
  return (
    <div>
      <div className="print-only mb-4 border-b border-border-strong pb-2">
        <p className="text-base font-semibold">{business?.businessName || 'Finance Management System'}</p>
        {business?.businessContact && <p className="text-xs">{business.businessContact}</p>}
      </div>
      <PageHeader
        title={title} subtitle={about} back={back ?? undefined}
        actions={sheets && (
          <>
            <Button variant="secondary" size="sm" icon={<Printer className="size-4" aria-hidden />} onClick={() => window.print()}>Print or PDF</Button>
            <Button variant="secondary" size="sm" icon={<FileSpreadsheet className="size-4" aria-hidden />} onClick={() => save('xlsx')}>Excel</Button>
            <Button variant="secondary" size="sm" icon={<FileText className="size-4" aria-hidden />} onClick={() => save('csv')}>CSV</Button>
          </>
        )}
      />
      {filters}
      <div className="space-y-6">{children}</div>
      <p className="print-only mt-4 text-xs">Created {formatDateTime(made)} by {user?.name}</p>
    </div>
  )
}
