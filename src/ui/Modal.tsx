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
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] animate-scale-in overflow-y-auto rounded-xl border border-border-base bg-surface-elevated p-0 text-text-primary shadow-pop"
      style={{ maxWidth: wide ? '48rem' : '32rem' }}
    >
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <h2 id={id} className="text-base font-semibold">{title}</h2>
        {onClose && <IconButton label="Close" onClick={onClose}><X className="size-4" aria-hidden /></IconButton>}
      </div>
      <div className="px-5 py-4">{children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border-base px-5 py-3">{footer}</div>}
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
