import { type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef } from 'react'

export function Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  children,
  className = '',
}: {
  label: string
  htmlFor: string
  required?: boolean
  hint?: string
  error?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-text-primary">
        {label}
        {required && (
          <span className="ml-0.5 text-violet-500 dark:text-violet-400" aria-hidden>
            *
          </span>
        )}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-text-muted">{hint}</p>}
      {error && (
        <p className="text-xs font-medium text-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

const inputBase =
  'w-full rounded-lg border border-border-strong bg-surface-raised px-4 py-3 text-sm text-text-primary ' +
  'placeholder:text-text-muted shadow-none ' +
  'focus:border-violet-500 focus:ring-1 focus:ring-violet-500 focus:ring-offset-0 ' +
  'disabled:bg-surface-sunken disabled:text-text-muted dark:bg-surface-raised dark:border-border-strong ' +
  'aria-[invalid=true]:border-error aria-[invalid=true]:focus:ring-error ' +
  'touch-ready transition-colors duration-200'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className = '', invalid, ...rest }, ref) {
    return (
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={`${inputBase} ${className}`}
        {...rest}
      />
    )
  },
)

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }
>(function Select({ className = '', invalid, children, ...rest }, ref) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={`${inputBase} appearance-none pr-10 ${className}`}
      {...rest}
    >
      {children}
    </select>
  )
})

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }
>(function Textarea({ className = '', invalid, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      rows={3}
      className={`${inputBase} resize-y ${className}`}
      {...rest}
    />
  )
})
