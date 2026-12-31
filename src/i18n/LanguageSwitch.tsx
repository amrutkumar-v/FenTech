import { useToast } from '@/ui/Toast'
import { setLanguage, useLanguage, type Language } from './language'

/** Each language is written in its own script, so everyone finds theirs. */
const LANGUAGES: { id: Language; name: string; label: string }[] = [
  { id: 'kn', name: 'ಕನ್ನಡ', label: 'ಕನ್ನಡ' },
  { id: 'en', name: 'English', label: 'English' },
]

export function LanguageSwitch({ large = false }: { large?: boolean }) {
  const current = useLanguage()
  const toast = useToast()
  return (
    <div role="group" aria-label="Language" className={`flex shrink-0 rounded-lg border border-border-base bg-surface-sunken p-0.5 ${large ? 'w-full' : ''}`}>
      {LANGUAGES.map((l) => (
        <button
          key={l.id} type="button" lang={l.id} translate="no" aria-pressed={current === l.id}
          onClick={() => void setLanguage(l.id).catch((err: unknown) => toast.error('The language could not be changed', err))}
          className={`rounded-md font-medium transition-colors ${large ? 'min-h-11 flex-1 text-base' : 'min-h-9 px-2.5 text-[0.8125rem]'} ${current === l.id ? `bg-brand text-white ${large ? '' : 'max-sm:hidden'}` : 'text-text-secondary hover:bg-surface-hover'}`}
        >
          {l.name}
        </button>
      ))}
    </div>
  )
}
