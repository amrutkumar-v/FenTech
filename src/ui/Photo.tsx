import { useEffect, useId, useMemo } from 'react'
import { Camera, X } from 'lucide-react'
import type { PhotoRef } from '@/domain/types'
import { formatFileSize } from '@/lib/format'

function Preview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <li className="flex items-center gap-3 text-xs text-text-secondary">
      <img src={url} alt="" className="size-14 rounded-md border border-border-base object-cover" />
      <span className="min-w-0 flex-1 truncate">{file.name} · {formatFileSize(file.size)}</span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 font-medium text-error hover:bg-error-soft">
        <X className="size-3.5" aria-hidden /> Remove
      </button>
    </li>
  )
}

/** One large round photo to tap: for a person. */
export function FacePhoto({ file, current, onChange }: { file?: File; current?: string; onChange: (files: File[]) => void }) {
  const id = useId()
  const url = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const shown = url ?? current
  return (
    <div className="flex flex-col items-center gap-1">
      <label htmlFor={id} className="flex cursor-pointer flex-col items-center gap-2 rounded-xl p-2 text-sm font-medium text-accent focus-within:ring-2 focus-within:ring-accent">
        {shown ? <img src={shown} alt="" className="size-28 rounded-full border border-border-base object-cover" />
          : <span className="flex size-28 items-center justify-center rounded-full border-2 border-dashed border-border-strong bg-surface-sunken"><Camera className="size-9" aria-hidden /></span>}
        {shown ? 'Change photo' : 'Take a photo (optional)'}
        <input id={id} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => {
          const picked = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (picked.length) onChange(picked)
        }} />
      </label>
      {file && <button type="button" onClick={() => onChange([])} className="min-h-9 px-2 text-xs font-medium text-error">Remove</button>}
    </div>
  )
}

export function PhotoInput({ label, hint, error, required, files, onChange, multiple }: {
  label: string; hint?: string; error?: string; required?: boolean; files: File[]; onChange: (files: File[]) => void; multiple?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-text-primary">{label}{required && <span className="ml-0.5 text-error" aria-hidden>*</span>}</span>
      <label
        htmlFor={id}
        className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-3 text-sm text-text-secondary hover:bg-surface-hover focus-within:ring-2 focus-within:ring-accent ${error ? 'border-error' : 'border-border-strong'}`}
      >
        <Camera className="size-4" aria-hidden /> {files.length && !multiple ? 'Choose another photo' : multiple ? 'Add photos' : 'Choose or take a photo'}
        <input
          id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} className="sr-only" aria-invalid={!!error}
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? [])
            e.target.value = ''
            if (picked.length) onChange(multiple ? [...files, ...picked] : picked)
          }}
        />
      </label>
      {files.length > 0 && <ul className="space-y-2">{files.map((f, i) => <Preview key={`${f.name}-${f.lastModified}-${i}`} file={f} onRemove={() => onChange(files.filter((_, n) => n !== i))} />)}</ul>}
      {error ? <p className="text-xs font-medium text-error" role="alert">{error}</p> : hint && <p className="text-xs text-text-muted">{hint}</p>}
    </div>
  )
}

export function PhotoGallery({ photos, emptyLabel = 'No photos' }: { photos: PhotoRef[]; emptyLabel?: string }) {
  if (photos.length === 0) return <p className="text-xs text-text-muted">{emptyLabel}</p>
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((p) => (
        <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-lg border border-border-base bg-surface-sunken hover:border-border-strong">
          <img src={p.url} alt={p.fileName} className="size-full object-cover" loading="lazy" />
        </a>
      ))}
    </div>
  )
}
