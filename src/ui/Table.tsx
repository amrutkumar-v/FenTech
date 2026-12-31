import type { ReactNode } from 'react'
import { formatDate } from '@/lib/dates'
import { formatINR } from '@/lib/format'
import type { CellType, CellValue, Sheet } from '@/lib/export'

/** One definition for the screen, the printed page, CSV and Excel, so they cannot differ. */
export interface Column<T> {
  header: string
  type?: CellType
  value: (row: T) => CellValue
  /** Richer display; exports always use `value`. */
  render?: (row: T) => ReactNode
  total?: CellValue
  /** Typed by a person: never translated. */
  typed?: boolean
  /** Its value is shown inside another column on screen, but exported on its own. */
  exportOnly?: boolean
  /** ₹0.00 only says that nothing happened: shown in grey, and left out on a phone. */
  quietZero?: boolean
}

const isZero = (v: CellValue) => typeof v === 'string' && /^-?0+(\.0+)?$/.test(v)

export function toSheet<T>(title: string, columns: Column<T>[], rows: T[], notes?: string[]): Sheet {
  return {
    title,
    notes,
    columns: columns.map((c) => ({ header: c.header, type: c.type ?? 'text' })),
    rows: rows.map((r) => columns.map((c) => c.value(r))),
    totals: columns.some((c) => c.total !== undefined) ? columns.map((c) => c.total) : undefined,
  }
}

function show(value: CellValue, type: CellType | undefined): ReactNode {
  if (value === null || value === undefined || value === '') return null
  if (type === 'money') return formatINR(String(value))
  if (type === 'date') return formatDate(String(value))
  return value
}

const align = (type?: CellType) => (type === 'money' || type === 'number' ? 'text-right num whitespace-nowrap' : type === 'date' ? 'text-left num whitespace-nowrap' : 'text-left')

export function DataTable<T>({ columns: all, rows, rowKey, caption, empty }: {
  columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; caption: string; empty?: ReactNode
}) {
  if (rows.length === 0 && empty) return <>{empty}</>
  const columns = all.filter((c) => !c.exportOnly)
  const totals = columns.some((c) => c.total !== undefined)
  return (
    <div className="print-scroll overflow-x-auto">
      <table role="table" className="stack-table w-full border-collapse text-sm md:max-lg:text-[0.8125rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr role="row" className="border-y border-border-base bg-surface-sunken">
            {columns.map((c, i) => (
              <th key={i} role="columnheader" scope="col" className={`px-2.5 max-lg:px-1.5 py-2 text-xs first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5 font-semibold text-text-muted align-bottom ${align(c.type).replace('whitespace-nowrap', '')}`}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr role="row" key={rowKey(row)} className="border-b border-border-base transition-colors last:border-0 hover:bg-surface-sunken">
              {columns.map((c, i) => {
                const plain = c.render ? c.render(row) : show(c.value(row), c.type)
                const content = c.typed && plain !== null ? <span translate="no">{plain}</span> : plain
                const nil = c.quietZero && isZero(c.value(row))
                return <td key={i} role="cell" data-label={c.header} data-empty={content === null || undefined} data-nil={nil || undefined} data-head={(i === 0 && c.type !== 'date') || undefined} className={`px-2.5 max-lg:px-1.5 py-3 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5 align-top ${nil ? 'text-text-muted' : 'text-text-primary'} ${align(c.type)}`}>{content}</td>
              })}
            </tr>
          ))}
        </tbody>
        {totals && (
          <tfoot>
            <tr role="row" className="border-t-2 border-border-strong font-semibold">
              {columns.map((c, i) => {
                const content = show(c.total, c.type === 'date' ? 'text' : c.type)
                return <td key={i} role="cell" data-head={i === 0 || undefined} data-label={i === 0 ? '' : c.header} data-empty={content === null || undefined} className={`px-2.5 max-lg:px-1.5 py-2.5 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5 ${align(c.type)}`}>{content}</td>
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}
