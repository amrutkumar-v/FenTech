import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { getApi } from '@/api/provider'
import type { Insight, RecordSearchResult } from '@/domain/types'
import { dueColumns } from '@/features/accounts/dueColumns'
import { accountColumns } from '@/features/reports/AccountReports'
import { TRANSACTION_COLUMNS } from '@/features/transactions/columns'
import { formatINR, plural } from '@/lib/format'
import { Button } from '@/ui/Button'
import { Card, CardBody, CardHeader, Notice, PageHeader } from '@/ui/Card'
import { Input } from '@/ui/Input'
import { EmptyState, Loaded } from '@/ui/States'
import { DataTable } from '@/ui/Table'

const EXAMPLES = ['overdue gold', 'payments last month', 'cash received this week', 'outstanding above 50000', 'upcoming next 7 days']
const GROUPS: [Insight['kind'], string][] = [['action', 'To do'], ['duplicate', 'Possible duplicates'], ['pattern', 'Unusual entries'], ['upcoming', 'Coming up'], ['summary', 'Summary']]

function Results({ r }: { r: RecordSearchResult }) {
  if (r.kind === 'none') return <Notice tone="warning">{r.understoodAs}</Notice>
  const shown = r.transactions.length + r.accounts.length + r.dues.length + r.customers.length
  return (
    <Card className="overflow-hidden">
      <CardHeader title={r.understoodAs} subtitle={`${plural(r.total, 'result')}${r.amount ? `, ${formatINR(r.amount)} in total` : ''}${shown < r.total ? `. The first ${shown} are listed; the total covers all.` : ''}`} />
      {r.total === 0 ? <EmptyState title="No records match" />
        : r.kind === 'transactions' ? <DataTable caption="Results" columns={TRANSACTION_COLUMNS} rows={r.transactions} rowKey={(t) => t.id} />
        : r.kind === 'accounts' ? <DataTable caption="Results" columns={accountColumns()} rows={r.accounts} rowKey={(a) => a.id} />
        : r.kind === 'dues' ? <DataTable caption="Results" columns={dueColumns(true)} rows={r.dues} rowKey={(d) => d.scheduleItemId} />
        : <ul className="divide-y divide-border-base border-t border-border-base text-sm">{r.customers.map((c) => <li key={c.id}><Link to={`/customers/${c.id}`} className="flex justify-between gap-3 px-4 py-3 hover:bg-surface-hover"><span><span className="font-medium">{c.name}</span> <span className="num text-text-muted">{c.phone}</span></span><span className="num font-medium">{formatINR(c.totalOutstanding.total)}</span></Link></li>)}</ul>}
    </Card>
  )
}

export default function InsightsPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const [draft, setDraft] = useState({ from: q, text: q })
  if (draft.from !== q) setDraft({ from: q, text: q }) // a new search from the top bar
  const results = useQuery({ queryKey: ['search', q], queryFn: () => getApi().searchRecords(q), enabled: !!q })
  const insights = useQuery({ queryKey: ['insights'], queryFn: () => getApi().getInsights() })
  const ask = (text: string) => setParams(text.trim() ? { q: text.trim() } : {})
  return (
    <div className="space-y-6">
      <PageHeader title="Insights" subtitle="Found by fixed rules in your own records. Nothing here changes a record, and no data leaves this system." />
      <Card><CardBody>
        <form role="search" className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(draft.text) }}>
          <Input type="search" aria-label="Ask about your records" placeholder="Ask in simple words" value={draft.text} onChange={(e) => setDraft({ from: q, text: e.target.value })} />
          <Button type="submit" icon={<Search className="size-4" aria-hidden />}>Search</Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">{EXAMPLES.map((x) => <button key={x} type="button" onClick={() => ask(x)} className="min-h-8 rounded-full border border-border-base px-3 text-xs text-text-secondary hover:border-border-strong hover:bg-surface-hover">{x}</button>)}</div>
      </CardBody></Card>
      {q && <Loaded query={results}>{(r) => <Results r={r} />}</Loaded>}
      <Loaded query={insights}>
        {(data) => (
          <div className="space-y-6">
            {GROUPS.map(([kind, title]) => {
              const items = data.items.filter((i) => i.kind === kind)
              return items.length > 0 && (
                <section key={kind}><h2 className="mb-2 text-sm font-semibold">{title}</h2>
                  <Card className="overflow-hidden"><ul className="divide-y divide-border-base">
                    {items.map((i) => <li key={i.id} className="px-4 py-3"><p className="text-sm font-medium">{i.link ? <Link to={i.link} className="hover:underline">{i.title}</Link> : i.title}</p><p className="mt-0.5 text-sm text-text-secondary">{i.detail}</p><p className="mt-1 text-xs text-text-muted">Rule: {i.rule}</p></li>)}
                  </ul></Card>
                </section>
              )
            })}
          </div>
        )}
      </Loaded>
    </div>
  )
}
