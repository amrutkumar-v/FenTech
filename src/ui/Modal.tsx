import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button, IconButton } from './Button'

export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose?: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || !open) return
    const opener = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      // React has already removed the dialog, so the browser cannot return the focus itself.
      const lost = !document.activeElement || document.activeElement === document.body
      if (lost && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [open])
  if (!open) return null // unmounted contents never keep old input
  return (
    <dialog
      ref={ref} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose?.() }}
      className="m-auto mb-0 max-h-[calc(100dvh-1.5rem)] w-full animate-sheet-in overflow-hidden rounded-t-2xl border border-border-base bg-surface-elevated p-0 text-text-primary shadow-pop open:flex open:flex-col max-sm:max-w-none! sm:mb-auto sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)] sm:animate-scale-in sm:rounded-2xl"
      style={{ maxWidth: wide ? '48rem' : '32rem' }}
    >
      <div className="flex shrink-0 items-center justify-between gap-3 pb-1 pl-5 pr-3 pt-3">
        <h2 id={id} className="py-1.5 text-lg font-semibold tracking-tight">{title}</h2>
        {onClose && <IconButton label="Close" onClick={onClose}><X className="size-4" aria-hidden /></IconButton>}
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-5 pt-2">{children}</div>
      {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border-base bg-surface-sunken px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 max-sm:*:flex-1">{footer}</div>}
    </dialog>
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel, danger, loading, disabled }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; children: ReactNode; confirmLabel: string; danger?: boolean; loading?: boolean; disabled?: boolean
}) {
  return (
    <Modal
      open={open} onClose={loading ? undefined : onClose} title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} disabled={disabled}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-text-secondary">{children}</div>
    </Modal>
  )
}
