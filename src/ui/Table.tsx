import type { ReactNode } from 'react'
import { useId } from 'react'

export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  align?: 'left' | 'right' | 'center'
  className?: string
  hideOnMobile?: boolean
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  empty,
  dense,
  caption,
}: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  empty?: ReactNode
  dense?: boolean
  caption?: string
}) {
  const id = useId()
  if (rows.length === 0 && empty) {
    return <>{empty}</>
  }
  const pad = dense ? 'px-4 py-2' : 'px-4 py-3 sm:px-6'
  return (
    <div className="w-full rounded-lg border border-border-base bg-surface-raised shadow-sm overflow-hidden">
      <table className="w-full border-collapse text-sm" aria-labelledby={caption ? id : undefined}>
        {caption && (
          <caption id={id} className="sr-only">{caption}</caption>
        )}
        <thead>
          <tr className="border-b border-border-base bg-surface-sunken/40 dark:bg-surface-sunken/20 text-left">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={`${pad} text-xs font-semibold uppercase tracking-wider text-text-muted ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : ''} ${c.className ?? ''}`}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-b border-border-base last:border-0 hover:bg-surface-raised transition-colors">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`${pad} align-top text-text-primary ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : ''} ${c.className ?? ''}`}
                >
                  <span className={c.hideOnMobile ? 'hidden sm:inline' : undefined}>{c.render(row)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function RecordList<T>({
  items,
  renderItem,
  rowKey,
}: {
  items: T[]
  renderItem: (item: T) => ReactNode
  rowKey: (item: T) => string
}) {
  return (
    <ul className="divide-y divide-border-base rounded-lg border border-border-base bg-surface-raised shadow-sm overflow-hidden">
      {items.map((item) => (
        <li key={rowKey(item)} className="px-5 py-4 hover:bg-surface-raised transition-colors">
          {renderItem(item)}
        </li>
      ))}
    </ul>
  )
}
