/** Theme handling: light / dark / system. Stored in localStorage. */
export type ThemePref = 'light' | 'dark' | 'system'

const KEY = 'fms.theme'

export function applyStoredTheme(): void {
  const stored = localStorage.getItem(KEY)
  // Migrate removed 'forest' theme (and anything invalid) to 'system'
  const pref: ThemePref =
    stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
  applyTheme(pref)
}

export function applyTheme(pref: ThemePref): void {
  const root = document.documentElement
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const resolved: ThemePref =
    pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref
  root.classList.remove('light', 'dark')
  root.classList.add(resolved)
  localStorage.setItem(KEY, pref)
}

export function getThemePref(): ThemePref {
  const stored = localStorage.getItem(KEY)
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  const pref = getThemePref()
  if (pref === 'system') applyTheme('system')
})
