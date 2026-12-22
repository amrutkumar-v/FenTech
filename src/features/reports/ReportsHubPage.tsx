import { Link } from 'react-router-dom'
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
      <div className="space-y-6">
        {GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.needs || can(i.needs)) })).filter((g) => g.items.length).map((g) => (
          <section key={g.title}><h2 className="mb-2 text-sm font-semibold">{g.title}</h2>
            <Card className="overflow-hidden"><ul className="divide-y divide-border-base">{g.items.map((i) => <li key={i.to}><Link to={i.to} className="block px-4 py-3 hover:bg-surface-hover"><span className="block text-sm font-medium">{i.title}</span><span className="text-xs text-text-muted">{i.text}</span></Link></li>)}</ul></Card>
          </section>
        ))}
      </div>
    </div>
  )
}
