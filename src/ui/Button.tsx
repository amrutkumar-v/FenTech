import { type ButtonHTMLAttributes, forwardRef } from 'react'
import { Loader2 } from 'lucide-react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: React.ReactNode
}

const variantCls: Record<Variant, string> = {
  primary:
    'bg-violet-600 text-white hover:bg-violet-500 active:bg-violet-700 disabled:bg-violet-700/60 disabled:text-white/40 border border-violet-600/30 hover:border-violet-500 shadow-sm hover:shadow-violet transition-all duration-200',
  secondary:
    'bg-surface-raised text-text-primary hover:bg-surface-hover dark:bg-surface-raised dark:text-text-primary dark:hover:bg-surface-elevated border border-border-base hover:border-blue-500/30 dark:border-border-base dark:hover:border-blue-500/20 transition-all duration-200',
  ghost:
    'bg-transparent text-text-secondary hover:bg-surface-raised hover:text-text-primary dark:hover:bg-surface-raised dark:hover:text-text-primary border border-transparent hover:border-blue-500/20 dark:border-transparent dark:hover:border-blue-500/10 transition-all duration-200',
  outline:
    'border border-border-strong bg-surface-raised text-text-primary hover:bg-surface-hover hover:text-text-primary dark:bg-surface-raised dark:text-text-primary dark:hover:bg-surface-elevated border-blue-500/20 hover:border-blue-500 dark:border-blue-500/30 dark:hover:border-blue-400 transition-all duration-200',
  danger:
    'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 disabled:bg-red-600/60 border border-red-600/30 hover:border-red-700 shadow-sm hover:shadow-md transition-all duration-200',
}

const sizeCls: Record<Size, string> = {
  sm: 'h-9 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-base gap-2',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, className = '', children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={`relative inline-flex items-center justify-center rounded-lg font-medium touch-ready transition-all duration-200 border border-white/5
        focus-visible:outline-2 focus-visible:outline-violet-500 focus-visible:outline-offset-2
        disabled:cursor-not-allowed disabled:opacity-50 disabled:pointer-events-none
        ${variantCls[variant]} ${sizeCls[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

export function IconButton({
  label,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={`relative inline-flex size-10 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-raised hover:text-text-primary border border-white/5 transition-all duration-200 touch-ready ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
