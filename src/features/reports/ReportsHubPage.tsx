import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import type { Permission } from '@/domain/permissions'
import { Card, PageHeader } from '@/ui/Card'

const GROUPS: { title: string; items: { to: string; title: string; text: string; needs?: Permission }[] }[] = [
  { title: 'Money received and paid', items: [
    { to: '/reports/daily', title: 'Daily activity', text: 'Payments, disbursements, expenses and cash for a day or period' },
    { to: '/reports/weekly', title: 'Weekly collections', text: 'Who paid, what is due and what is late' },
    { to: '/reports/collections', title: 'Collections by day or month', text: 'Split into principal, interest and other dues' },
    { to: '/reports/monthly', title: 'Month comparison', text: 'This month beside last month' },
  ] },
  { title: 'Accounts', items: [
    { to: '/reports/outstanding', title: 'Outstanding', text: 'What every open account still owes' },
    { to: '/reports/finance-types', title: 'Finance types', text: 'Gold, papers, property, free hand and other compared' },
    { to: '/reports/overdue', title: 'Overdue', text: 'Late instalments with phone numbers' },
    { to: '/reports/schedules', title: 'Instalment schedules', text: 'All scheduled instalments' },
    { to: '/reports/closed', title: 'Closed accounts', text: 'Accounts settled in a period' },
    { to: '/reports/customer', title: 'Customer statement', text: 'Everything about one customer' },
  ] },
  { title: 'Control', items: [{ to: '/reports/audit', title: 'Audit trail', text: 'Who did what, and when', needs: 'audit:read' }] },
]

export default function ReportsHubPage() {
  const { can } = useAuth()
  return (
    <div>
      <PageHeader title="Reports" subtitle="Each report can be printed, saved as PDF, or exported to Excel and CSV." />
      <div className="space-y-7">
        {GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.needs || can(i.needs)) })).filter((g) => g.items.length).map((g) => (
          <section key={g.title}><h2 className="mb-2.5 text-[0.9375rem] font-semibold tracking-tight">{g.title}</h2>
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">{g.items.map((i) => <li key={i.to}><Card className="h-full transition-colors hover:border-accent/50"><Link to={i.to} className="flex h-full items-center justify-between gap-3 rounded-xl px-4 py-3.5"><span><span className="block text-sm font-medium">{i.title}</span><span className="mt-0.5 block text-[0.8125rem] text-text-muted">{i.text}</span></span><ChevronRight className="size-4 shrink-0 text-text-muted" aria-hidden /></Link></Card></li>)}</ul>
          </section>
        ))}
      </div>
    </div>
  )
}
