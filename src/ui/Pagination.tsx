import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <nav aria-label="Pages" className="no-print flex items-center justify-between gap-2 border-t border-border-base px-4 py-3">
      <p className="text-xs text-text-muted">Page {page} of {pages} · {total} total</p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page <= 1} icon={<ChevronLeft className="size-3.5" aria-hidden />} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next <ChevronRight className="size-3.5" aria-hidden /></Button>
      </div>
    </nav>
  )
}
