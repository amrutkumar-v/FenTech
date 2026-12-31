import { useSyncExternalStore } from 'react'
import { translatePage } from './page'
import type { Translate } from './translate'

/** The language of the screens, remembered on this device. Records are stored exactly as they were typed. */
export type Language = 'en' | 'kn'

const KEY = 'fms.language'
const listeners = new Set<() => void>()
let language: Language = 'en'
let translate: Translate | null = null
let apply: ReturnType<typeof translatePage> | null = null

export async function setLanguage(next: Language): Promise<void> {
  const [list, engine] = next === 'kn' ? await Promise.all([import('./kn'), import('./translate')]) : []
  translate = list && engine ? engine.makeTranslator(list.KANNADA) : null
  language = next
  localStorage.setItem(KEY, next)
  document.documentElement.lang = next
  apply ??= translatePage(document.documentElement)
  apply(translate)
  listeners.forEach((l) => l())
}

export async function initLanguage(): Promise<void> {
  if (localStorage.getItem(KEY) === 'kn') await setLanguage('kn').catch(() => undefined)
}

/** For the few texts that are not on the page, such as a browser question. */
export const say = (text: string) => translate?.(text) ?? text

export const useLanguage = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => language)
