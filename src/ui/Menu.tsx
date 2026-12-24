import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from './Button'

/** A button that opens a short list of actions. Escape, a choice or a click elsewhere closes it. */
export function ActionMenu({ label, icon, items }: { label: string; icon?: ReactNode; items: { label: string; hint?: string; icon?: ReactNode; run: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      opener.current?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div ref={box} className="relative">
      <Button ref={opener} variant="secondary" size="sm" icon={icon} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {label}<ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </Button>
      {open && (
        <ul id={id} className="absolute right-0 top-full z-20 mt-1.5 w-56 animate-scale-in rounded-xl border border-border-base bg-surface-elevated p-1 shadow-pop max-sm:left-0 max-sm:right-auto">
          {items.map((i) => (
            <li key={i.label}>
              <button type="button" onClick={() => { setOpen(false); opener.current?.focus(); i.run() }} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium text-text-primary transition-colors hover:bg-surface-hover [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-text-muted">
                {i.icon}<span>{i.label}{i.hint && <span className="block text-xs font-normal text-text-muted">{i.hint}</span>}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
