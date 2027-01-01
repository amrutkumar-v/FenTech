import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getApi } from '@/api/provider'
import type { CustomerSummary } from '@/domain/types'
import { formatINR, plural } from '@/lib/format'
import { useDebounced } from '@/lib/useDebounced'
import { Field, Input } from '@/ui/Input'
import { Loaded } from '@/ui/States'

/** Finds a customer by name or phone, however many there are. */
export function CustomerPicker({ onPick, error }: { onPick: (c: CustomerSummary) => void; error?: string }) {
  const [q, setQ] = useState('')
  const search = useDebounced(q.trim())
  const query = useQuery({
    queryKey: ['customers', 'picker', search],
    queryFn: () => getApi().listCustomers({ search: search || undefined, status: 'active', page: 1, pageSize: 8 }),
    placeholderData: (prev) => prev,
  })
  return (
    <div>
      <Field label="Customer" htmlFor="customer-search" required error={error}>
        <Input id="customer-search" type="search" autoComplete="off" placeholder="Name or phone number" value={q} onChange={(e) => setQ(e.target.value)} />
      </Field>
      <div className="mt-2 rounded-lg border border-border-base">
        <Loaded query={query}>
          {(data) => data.items.length === 0 ? <p className="px-4 py-3 text-sm text-text-muted">No customer matches.</p> : (
            <ul className="divide-y divide-border-base">
              {data.items.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => onPick(c)} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-surface-hover">
                    <span className="min-w-0"><span className="block truncate text-sm font-medium">{c.name}</span><span className="num text-xs text-text-muted">{c.fatherName && <><span translate="no">{c.fatherName}</span> · </>}{c.phone && `${c.phone} · `}{plural(c.activeAccountCount, 'open account')}</span></span>
                    <span className="num shrink-0 text-sm">{formatINR(c.totalOutstanding.total)}</span>
                  </button>
                </li>
              ))}
              {data.total > data.items.length && <li className="px-4 py-2 text-xs text-text-muted">{data.total - data.items.length} more. Type a name to narrow the list.</li>}
            </ul>
          )}
        </Loaded>
      </div>
    </div>
  )
}
