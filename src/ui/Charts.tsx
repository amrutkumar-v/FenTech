import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { formatCompactINR, formatINR } from '@/lib/format'

/**
 * SVG charts. Heights use JS numbers because pixels need no more precision;
 * every figure shown in text is the exact decimal string.
 */
export interface Series { key: string; label: string; color: string }
export interface Point { key: string; label: string; values: Record<string, string>; total: string }

export const COMPONENT_SERIES: Series[] = [
  { key: 'principal', label: 'Principal', color: 'var(--chart-1)' },
  { key: 'interest', label: 'Interest', color: 'var(--chart-2)' },
  { key: 'other', label: 'Other dues', color: 'var(--chart-3)' },
]

export function Legend({ series }: { series: Series[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
      {series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />{s.label}</li>)}
    </ul>
  )
}

/** Round axis steps: 1, 2 or 5 times a power of ten. */
function ticks(min: number, max: number): number[] {
  const span = Math.max(max - min, 1)
  const raw = span / 4
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= raw)!
  const out: number[] = []
  for (let v = Math.floor(min / step) * step; v < max + step * 0.999; v += step) out.push(v)
  return out
}

const H = 240
const PAD = { left: 52, right: 4, top: 10, bottom: 24 }

/** Rounded at the data end, square on the baseline. */
function bar(x: number, y: number, w: number, h: number, round: 'top' | 'bottom' | 'none'): string {
  const r = Math.min(4, h, w / 2)
  if (round === 'none' || r <= 0) return `M${x},${y}h${w}v${h}h${-w}z`
  return round === 'top'
    ? `M${x},${y + h}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z`
    : `M${x},${y}v${h - r}q0,${r} ${r},${r}h${w - 2 * r}q${r},0 ${r},${-r}v${-(h - r)}z`
}

export function StackedColumns({ points, series, label }: { points: Point[]; series: Series[]; label: string }) {
  const [active, setActive] = useState<number | null>(null)
  // Drawn at the real width, so the text keeps its size on a phone.
  const box = useRef<HTMLElement>(null)
  const [W, setW] = useState(640)
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setW(Math.max(240, Math.round(entry!.contentRect.width))))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])
  const sums = points.map((p) => {
    const v = series.map((s) => Number(p.values[s.key]))
    return { up: v.reduce((a, b) => a + Math.max(0, b), 0), down: v.reduce((a, b) => a + Math.min(0, b), 0) }
  })
  const scale = ticks(Math.min(0, ...sums.map((s) => s.down)), Math.max(1, ...sums.map((s) => s.up)))
  const [lo, hi] = [scale[0]!, scale.at(-1)!]
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom)
  const slot = (W - PAD.left - PAD.right) / Math.max(1, points.length)
  const width = Math.min(24, slot * 0.6)
  const every = Math.ceil(points.length / (W / 70))
  const shown = active === null ? null : points[active]
  const used = series.filter((s) => points.some((p) => Number(p.values[s.key]) !== 0))

  return (
    <figure ref={box} className="relative">
      <Legend series={used.length ? used : series.slice(0, 1)} />
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={label} onPointerLeave={() => setActive(null)}>
        {scale.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--border-strong)' : 'var(--chart-grid)'} strokeWidth="1" />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)" className="num">{formatCompactINR(t)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const x = PAD.left + slot * i + (slot - width) / 2
          let up = 0
          let down = 0
          const parts = series.map((s) => ({ s, v: Number(p.values[s.key]) })).filter((q) => q.v !== 0)
          const lastUp = parts.findLast((q) => q.v > 0)
          const lastDown = parts.findLast((q) => q.v < 0)
          return (
            <g key={p.key} opacity={active === null || active === i ? 1 : 0.55}>
              {parts.map((q) => {
                const from = q.v > 0 ? up : down
                if (q.v > 0) up += q.v
                else down += q.v
                const top = y(Math.max(from, from + q.v))
                const gap = from === 0 ? 0 : 2 // surface gap between stacked parts
                const height = Math.max(1, y(Math.min(from, from + q.v)) - top - gap)
                return <path key={q.s.key} fill={q.s.color} d={bar(x, q.v > 0 ? top : top + gap, width, height, q === lastUp ? 'top' : q === lastDown ? 'bottom' : 'none')} />
              })}
              {i % every === 0 && <text x={i === points.length - 1 && i > 0 ? W : x + width / 2} y={H - 6} textAnchor={i === points.length - 1 && i > 0 ? 'end' : 'middle'} fontSize="11" fill="var(--text-muted)">{p.label}</text>}
              <rect
                x={PAD.left + slot * i} y={PAD.top} width={slot} height={H - PAD.top - PAD.bottom} fill="transparent" tabIndex={0} role="img" className="outline-offset-0"
                aria-label={`${p.label}: ${formatINR(p.total)}`} onPointerMove={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              />
            </g>
          )
        })}
      </svg>
      {shown && active !== null && (
        <div
          className="pointer-events-none absolute top-8 z-10 min-w-40 rounded-lg border border-border-base bg-surface-elevated px-3 py-2 text-xs shadow-pop"
          style={active < points.length / 2 ? { left: `${((PAD.left + slot * (active + 1)) / W) * 100}%` } : { right: `${((W - PAD.left - slot * active) / W) * 100}%` }}
        >
          <p className="mb-1 text-text-muted">{shown.label}</p>
          <p className="num text-sm font-semibold text-text-primary">{formatINR(shown.total)}</p>
          {used.map((s) => (
            <p key={s.key} className="mt-0.5 flex items-center gap-2 text-text-secondary">
              <span className="h-0.5 w-3" style={{ background: s.color }} aria-hidden />
              <span className="num font-medium text-text-primary">{formatINR(shown.values[s.key])}</span> {s.label}
            </p>
          ))}
        </div>
      )}
    </figure>
  )
}

/** Horizontal bars for comparing one amount across names. */
export function BarList({ rows, color = 'var(--chart-1)' }: { rows: { key: string; label: ReactNode; value: string; note?: string; to?: string }[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.value)))
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const line = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-text-primary">{r.label}{r.note && <span className="ml-2 text-xs text-text-muted">{r.note}</span>}</span>
              <span className="num shrink-0 font-medium text-text-primary">{formatINR(r.value)}</span>
            </span>
            <span className="mt-1 block h-2" aria-hidden>
              <span className="block h-full rounded-r" style={{ width: `${Math.max(0, (Number(r.value) / max) * 100)}%`, minWidth: Number(r.value) > 0 ? 3 : 0, background: color }} />
            </span>
          </>
        )
        return <li key={r.key}>{r.to ? <Link to={r.to} className="block rounded-md hover:bg-surface-hover">{line}</Link> : line}</li>
      })}
    </ul>
  )
}

/** One total split into its parts, with exact amounts beside the names. */
export function SplitBar({ values }: { values: Record<string, string> }) {
  const parts = COMPONENT_SERIES.filter((s) => Number(values[s.key]) > 0)
  const total = parts.reduce((a, s) => a + Number(values[s.key]), 0)
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {parts.map((s) => <span key={s.key} style={{ width: `${(Number(values[s.key]) / total) * 100}%`, minWidth: 3, background: s.color }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
        {COMPONENT_SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden /> {s.label}
            <span className="num font-medium text-text-primary">{formatINR(values[s.key])}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
