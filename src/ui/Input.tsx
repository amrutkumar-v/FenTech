import {
  cloneElement, forwardRef, isValidElement, useId, type InputHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react'

/** Label, hint and error for one control; connects them for screen readers. */
export function Field({ label, htmlFor, required, hint, error, children, className = '' }: {
  label: ReactNode; htmlFor: string; required?: boolean; hint?: ReactNode; error?: string; children: ReactNode; className?: string
}) {
  const noteId = hint || error ? `${htmlFor}-note` : undefined
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, { 'aria-describedby': noteId, 'aria-invalid': error ? true : undefined, 'aria-required': required || undefined })
    : children
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-text-primary">
        {label}
        {required && <span className="ml-0.5 text-error" aria-hidden>*</span>}
      </label>
      {control}
      {error ? <p id={noteId} className="text-xs font-medium text-error" role="alert">{error}</p>
        : hint ? <p id={noteId} className="text-xs text-text-muted">{hint}</p> : null}
    </div>
  )
}

const base = `w-full min-w-0 rounded-lg border border-border-strong bg-surface-raised px-3 py-2.5 text-base text-text-primary transition-[border-color,box-shadow] duration-150 sm:text-sm
  placeholder:text-text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40
  disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-text-muted aria-[invalid=true]:border-error`

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className = '', ...rest }, ref) {
  return <input ref={ref} className={`${base} ${className}`} {...rest} />
})

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className = '', ...rest }, ref) {
  return <select ref={ref} className={`${base} ${className}`} {...rest} />
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className = '', rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={`${base} resize-y ${className}`} {...rest} />
})

export function MoneyInput({ value, onChange, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }) {
  return <Input inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} {...rest} className={`num ${rest.className ?? ''}`} />
}

export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="flex min-h-6 cursor-pointer items-start gap-2.5 text-sm text-text-secondary">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-brand" />
      <span>{children}</span>
    </label>
  )
}

/** Like Segmented, as large buttons that fill the width: for the main questions of a form. */
export function Choices<T extends string>({ label, value, options, onChange, error }: {
  label: string; value: T | ''; options: readonly { id: T; label: string; icon?: ReactNode }[]; onChange: (v: T) => void; error?: string
}) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={id} aria-describedby={error ? `${id}-error` : undefined}>
      <p id={id} className="mb-2 text-sm font-medium">{label}</p>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button
            key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border-2 px-2 py-2 text-center text-sm font-medium leading-tight transition-colors ${value === o.id ? 'border-accent bg-accent-soft text-accent' : 'border-border-base text-text-secondary hover:bg-surface-hover'}`}
          >
            {o.icon}{o.label}
          </button>
        ))}
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-error" role="alert">{error}</p>}
    </div>
  )
}

/** One choice out of a few, always visible. */
export function Segmented<T extends string>({ label, value, options, onChange, className = '' }: {
  label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; className?: string
}) {
  return (
    <div role="group" aria-label={label} className={`inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-border-base bg-surface-sunken p-1 [scrollbar-width:none] ${className}`}>
      {options.map((o) => (
        <button
          key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
          className={`min-h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-[0.8125rem] font-medium transition-colors focus-visible:-outline-offset-2 ${value === o.id ? 'bg-brand text-white shadow-card' : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
